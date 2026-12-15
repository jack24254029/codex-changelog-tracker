import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import resets, sync


def record(n, kind="regular", observed=False):
    source = {"type": "observed"} if observed else {
        "type": "x_post", "author": "thsottiaux", "url": f"https://x.com/thsottiaux/status/{n}"}
    return dict(id=str(n), reset_type=kind, announced_at=f"2025-01-{n:02d}T01:00:00Z",
                text=f"fixture {n}", source=source)


def envelope(data, **extra):
    return dict(data=data, meta={"api_version": "v1"}, **extra)


def sample():
    latest = record(2, "banked")
    first = record(1, observed=True)
    return {
        "status": envelope(dict(latest_reset=latest, stats={"total": 2},
                                scheduled_reset=None, active_watch={"level": "strong"})),
        "resets?limit=100": envelope([latest], pagination={"has_more": True, "next_cursor": "page2"}),
        "resets?limit=100&cursor=page2": envelope([latest, first], pagination={"has_more": False, "next_cursor": None}),
    }


class ResetTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.base = Path(directory.name)
        self.proposal = self.base / "proposal"
        self.empty = {"items": [], "scheduled": None, "snapshot": "2025-01-01T00:00:00Z"}
        self.cache = self.base / "cache.json"
        self.pages = sample()

    def test_cursor_deduplication_and_automatic_watch_exclusion(self):
        rows, notice = resets.collect(self.pages.__getitem__)
        self.assertEqual([row["id"] for row in rows], ["2", "1"])
        self.assertNotIn("url", rows[1]["source"])
        self.assertNotIn("text", rows[0])
        self.assertIsNone(notice)
        self.assertEqual(resets.normalize(dict(record(1), id="2131602423676641488"))["id"], "2131602423676641488")

    def test_corrupt_sources(self):
        for key, bad in [
                ("reset_type", "unknown"), ("id", 1), ("id", ""), ("announced_at", "2025-01-01"),
                ("announced_at", "2099-01-01T00:00:00Z"), ("source", {"type": "other"}),
                ("source", {"type": "observed", "url": "https://x.com.evil.test/a"}),
                ("source", {"type": "observed", "url": "javascript:alert(1)"}),
                ("source", {"type": "x_post", "author": "thsottiaux"})]:
            with self.subTest(key=key), self.assertRaises((ValueError, TypeError)):
                resets.normalize(dict(record(1), **{key: bad}))
        for mutation in ("cycle", "missing", "empty", "total", "latest", "conflict", "version"):
            pages = sample()
            first = pages["resets?limit=100"]
            last = pages["resets?limit=100&cursor=page2"]
            status = pages["status"]["data"]
            if mutation == "cycle":
                last["pagination"] = first["pagination"]
            elif mutation == "missing":
                first["pagination"]["next_cursor"] = None
            elif mutation == "empty":
                first["data"] = []
            elif mutation == "total":
                status["stats"]["total"] = 3
            elif mutation == "latest":
                status["latest_reset"] = record(1)
            elif mutation == "conflict":
                last["data"][0] = dict(record(2), text="inconsistent")
            else:
                first["meta"]["api_version"] = "v2"
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                resets.collect(pages.__getitem__)

    def test_notice_and_edits(self):
        notice = dict(record(3), status="scheduled", scheduled_for=None)
        self.pages["status"]["data"]["scheduled_reset"] = notice
        rows, scheduled = resets.collect(self.pages.__getitem__)
        approved, count = resets.merge(self.empty, rows, scheduled, self.empty["snapshot"])
        self.assertEqual(count, 3)
        self.assertEqual(len(approved["items"]), 2)
        approved["items"][0].update(summary="編輯摘要", scope="範例")
        same, count = resets.merge(approved, rows, scheduled, self.empty["snapshot"])
        self.assertEqual(count, 0)
        self.assertEqual(same, approved)
        edited = resets.normalize(dict(record(2, "banked"), text="edited"))
        next_rows = [resets.normalize(record(3)), edited, rows[1]]
        result, count = resets.merge(approved, next_rows, None, self.empty["snapshot"])
        self.assertEqual(count, 3)
        self.assertEqual(result["items"][1]["summary"], "編輯摘要")
        self.assertIsNone(result["scheduled"])
        with self.assertRaises(ValueError):
            resets.merge(approved, next_rows[:1], None, self.empty["snapshot"])

    def test_304_requires_a_valid_cache(self):
        with patch.object(resets, "urlopen", side_effect=HTTPError("x", 304, "Not Modified", {}, None)):
            with self.assertRaises(HTTPError):
                resets.request("status", {}, {})
            cache = {"status": {"etag": '"x"', "body": self.pages["status"]}}
            fresh = {}
            self.assertEqual(resets.request("status", cache, fresh), self.pages["status"])
            self.assertEqual(fresh, cache)

    def test_outage_keeps_last_check_and_honors_rate_limit(self):
        previous = {"checked": "2025-02-01T00:00:00Z"}
        for error in [TimeoutError(), HTTPError("x", 503, "Unavailable", {}, None),
                      HTTPError("x", 429, "Wait", {"Retry-After": "600"}, None)]:
            with patch.object(resets, "urlopen", side_effect=error):
                status = resets.review(self.empty, self.proposal, previous, self.cache)
            self.assertTrue(status["failed"])
            self.assertEqual(status["checked"], previous["checked"])
            self.assertFalse(self.proposal.exists())
        self.assertGreater(resets.timestamp(status["retryAt"]), datetime.now(UTC) + timedelta(minutes=9))
        with patch.object(resets, "request") as get:
            self.assertEqual(resets.review(self.empty, self.proposal, status, self.cache), status)
            get.assert_not_called()

    def test_reset_only_proposal_is_not_public(self):
        approved = sync.read_archive(sync.ARCHIVE)
        items = approved["items"]
        incoming = {x["id"]: x for x in items}
        with (patch.object(resets, "read", return_value=self.empty),
              patch.object(resets, "request", side_effect=lambda path, *_: self.pages[path]),
              patch.object(resets, "CACHE", self.cache)):
            health = sync.review_sources(items, incoming, self.proposal, {})
        self.assertEqual(health["awaiting"], 0)
        self.assertEqual(health["resetStatus"]["awaiting"], 2)
        self.assertEqual((self.proposal / "updates.js").read_bytes(), sync.ARCHIVE.read_bytes())
        self.assertEqual((self.proposal / "feed.xml").read_bytes(), (sync.ROOT / "feed.xml").read_bytes())
        candidate = resets.read(self.proposal / "reset-data.js")
        self.assertEqual(len(candidate["items"]), 2)
        public = self.base / "dist"
        sync.build_site(public, items, approved["synced"], health)
        self.assertEqual((public / "assets/reset-data.js").read_bytes(), resets.ARCHIVE.read_bytes())
        self.assertIn("assets/reset-data.js", (public / "sw.js").read_text())
        with patch.object(resets, "request", side_effect=lambda path, *_: self.pages[path]):
            status = resets.review(candidate, self.base / "next", {}, self.cache)
        self.assertFalse(status["awaiting"])
        self.assertFalse((self.base / "next").exists())

    def test_main_archive_change_survives_reset_failure(self):
        items = sync.read_archive(sync.ARCHIVE)["items"]
        with patch.object(resets, "request", side_effect=TimeoutError()):
            health = sync.review_sources(items[1:], {x["id"]: x for x in items}, self.proposal, {})
        self.assertTrue(health["resetStatus"]["failed"])
        self.assertEqual(health["awaiting"], 1)
        self.assertEqual((self.proposal / "reset-data.js").read_bytes(), resets.ARCHIVE.read_bytes())
