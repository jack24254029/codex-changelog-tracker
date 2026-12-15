from datetime import UTC, datetime, timedelta
import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree import ElementTree as ET

from scripts import propose, resets, sync


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.items = sync.read_archive(sync.ARCHIVE)["items"]
        self.sandbox = TemporaryDirectory()
        self.addCleanup(self.sandbox.cleanup)
        self.root = Path(self.sandbox.name)

    def test_new_source_is_only_in_proposal(self):
        day = (datetime.now(UTC) + timedelta(days=1)).date().isoformat()
        new = sync.entry("fixture", day, "ChatGPT for iOS", "iOS")
        info = sync.prepare_review(self.items, {"fixture": new}, self.root / "proposal")
        self.assertEqual(info["awaiting"], 1)
        proposal = sync.read_archive(self.root / "proposal/updates.js")
        self.assertEqual(proposal["items"][0]["id"], "fixture")
        sync.build_site(self.root / "public", self.items, "2026-12-01T00:00Z", info)
        approved = sync.read_archive(self.root / "public/assets/updates.js")
        self.assertEqual(approved["items"], self.items)
        self.assertEqual(approved["awaiting"], 1)
        self.assertNotIn("fixture", (self.root / "public/feed.xml").read_text())

    def test_same_content_does_not_propose_timestamp_changes(self):
        current = {x["id"]: x for x in self.items}
        info = sync.prepare_review(self.items, current, self.root / "proposal")
        self.assertEqual(info["awaiting"], 0)
        self.assertFalse((self.root / "proposal").exists())

    def test_category_feeds_and_offline_assets(self):
        sync.build_site(self.root, self.items, "2026-12-02T00:00Z")
        for key, (_, test) in sync.FEEDS.items():
            feed = ET.parse(self.root / f"feed-{key}.xml")
            guids = [node.text for node in feed.findall("channel/item/guid")]
            self.assertTrue(guids)
            self.assertEqual(guids, [sync.SITE + "#" + x["id"] for x in self.items if test(x)][:50])
        manifest = json.loads((self.root / "manifest.webmanifest").read_text())
        self.assertEqual(manifest["scope"], "./")
        for icon in manifest["icons"]:
            self.assertTrue((self.root / icon["src"]).is_file())
        old = (self.root / "sw.js").read_text()
        self.assertNotIn("/*BUILD_ID*/", old)
        sync.build_site(self.root, self.items, "2026-12-03T00:00Z")
        self.assertNotEqual(old, (self.root / "sw.js").read_text())

    def test_only_bot_owned_branches_are_eligible(self):
        foreign = dict(isCrossRepository=True, headRefName=propose.PREFIX + "1")
        self.assertIsNone(propose.automation_pr([foreign]))
        human = dict(foreign, isCrossRepository=False, author={"login": "maintainer"})
        with self.assertRaises(RuntimeError):
            propose.automation_pr([human])
        with patch.dict(os.environ, {"GITHUB_EVENT_NAME": "pull_request"}):
            with self.assertRaises(RuntimeError):
                propose.propose()

    def simulate(self, opened=False, human=False, same=False, reset_only=False, existing_resets=False):
        empty = {"items": [], "scheduled": None, "snapshot": "2026-12-01T00:00:00Z"}
        reset_change = resets.read() if reset_only else empty
        reset_existing = resets.read() if existing_resets else empty
        branch = propose.PREFIX + "12"
        before = self.items[1:]
        candidate = self.items
        pulls = [dict(headRefName=branch, author={"login": "app/github-actions"},
                      headRefOid="tip", isCrossRepository=False)] if opened else []
        responses = {
            ("git", "rev-parse", "HEAD"): "mainsha",
            ("git", "ls-remote", "origin", "refs/heads/main"): "mainsha refs/heads/main",
            ("git", "rev-parse", "FETCH_HEAD"): "tip",
            ("git", "show", "tip:assets/updates.js"): sync.PREFIX + json.dumps({"items": candidate if same else before}),
            ("git", "show", "tip:assets/reset-data.js"): resets.PREFIX + json.dumps(reset_existing),
            ("git", "log", "--format=%ae", "mainsha..tip"): "someone" if human else propose.AUTHOR,
        }
        calls = []

        def fake_run(*args):
            calls.append(args)
            if args[:3] == ("gh", "pr", "list"):
                return json.dumps(pulls)
            return responses.get(args, "")

        with (patch.dict(os.environ, GITHUB_REPOSITORY=propose.REPOSITORY, GITHUB_REF="refs/heads/main",
                         GITHUB_RUN_ID="12", GITHUB_EVENT_NAME="schedule"),
              patch.object(propose, "read_archive", side_effect=[{"items": candidate}, {"items": candidate if same else before}]),
              patch.object(resets, "read", side_effect=[reset_change, empty]),
              patch.object(resets, "write") as write_resets,
              patch.object(propose, "run", side_effect=fake_run),
              patch.object(propose.shutil, "copyfile"),
              patch.object(propose.subprocess, "run") as git):
            git.return_value.returncode = 0
            propose.propose()
            if existing_resets and not reset_only:
                write_resets.assert_called_once_with(propose.PROPOSAL / resets.ARCHIVE.name, reset_existing)
        return calls

    def test_reset_only_pr_and_unchanged_candidate(self):
        calls = self.simulate(same=True, reset_only=True)
        self.assertIn(("git", "add", "--", "assets/updates.js", "feed.xml", "assets/reset-data.js"), calls)
        self.assertTrue(any(args[:3] == ("gh", "pr", "create") for args in calls))
        for call in self.simulate(same=True, reset_only=True, opened=True, existing_resets=True):
            self.assertNotIn("push", call)
            self.assertNotIn("create", call)

    def test_changelog_can_advance_with_pending_reset_proposal(self):
        calls = self.simulate(opened=True, existing_resets=True)
        self.assertTrue(any(args[:2] == ("git", "push") for args in calls))

    def test_manual_review_required_and_no_duplicate_pr(self):
        calls = self.simulate()
        self.assertTrue(any(args[:3] == ("gh", "pr", "create") for args in calls))
        self.assertTrue(any(args[:2] == ("git", "push") for args in calls))
        updated = self.simulate(opened=True)
        self.assertTrue(any(args[:2] == ("git", "push") for args in updated))
        self.assertFalse(any(args[:3] == ("gh", "pr", "create") for args in updated))
        for args in calls + updated:
            self.assertNotIn("--force", args)
            self.assertNotIn("merge", args)
            self.assertNotIn("review", args)
        for args in self.simulate(same=True) + self.simulate(opened=True, human=True):
            self.assertNotIn("push", args)
            self.assertNotIn("create", args)
