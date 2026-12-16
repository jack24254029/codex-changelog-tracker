import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from unittest.mock import patch
from xml.etree import ElementTree as ET

from scripts import sync

RSS = b"""<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<item><title>Codex CLI Release: 1.2.3</title>
<link>https://learn.chatgpt.com/docs/changelog#github-release-42</link>
<pubDate>Mon, 14 Dec 2026 00:00:00 GMT</pubDate>
<content:encoded>Windows and MCP fixes</content:encoded></item>
<item><title>Chat and Work are now in one place</title>
<link>https://developers.openai.com/codex/changelog/#codex-chat</link>
<pubDate>Mon, 14 Dec 2026 00:00:00 GMT</pubDate>
<content:encoded>ChatGPT and Codex</content:encoded></item>
</channel></rss>"""
HELP = b"""<h1>ChatGPT releases</h1><h1><b>December 14, 2026</b></h1>
<h2>Chat and Work are now in one place</h2>
<h2><b>Mobile layout</b></h2><p>Android and iOS</p>
<h1>October 30, 2026</h1><h2>Older change</h2>"""
CLI_LINK = "<p>See the full release notes on GitHub.</p>"


class SyncTests(unittest.TestCase):
    def test_classify_merge_and_date_cutoff(self):
        rows = sync.combine(RSS, HELP)
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows["github-release-42"]["version"], "1.2.3")
        self.assertIn("MCP", rows["github-release-42"]["summary"])
        self.assertEqual(rows["github-release-42"]["products"], ["Codex"])
        self.assertTrue(rows["codex-chat"]["help"])
        self.assertCountEqual(rows["codex-chat"]["products"], ["ChatGPT", "Codex"])
        self.assertEqual(rows["help-2026-12-14-mobile-layout"]["topic"], "行動版")

    def test_repeated_sync_preserves_edits_and_history(self):
        new = sync.combine(RSS, HELP)
        old = sync.merge([], new)
        old[0].update(summary="校訂摘要", pending=False)
        del new["codex-chat"]
        once = sync.merge(old, new)
        self.assertEqual(once, sync.merge(once, new))
        self.assertEqual(len(once), 3)
        self.assertEqual(once[0]["summary"], "校訂摘要")

    def test_help_first_then_rss(self):
        new = sync.combine(RSS, HELP)
        previous = dict(new["codex-chat"], id="help-old", summary="先前整理", pending=False)
        result = sync.merge([previous], new)
        self.assertEqual(len(result), 3)
        self.assertEqual(result[1]["summary"], "先前整理")
        self.assertEqual(result[1]["id"], "codex-chat")

    def test_classification_uses_release_content(self):
        def classify(title):
            return sync.annotate(sync.entry("example", "2026-01-01", title, ""))
        self.assertEqual(classify("WSL Hooks and MCP")["tags"], ["MCP", "Hooks", "Windows", "WSL"])
        self.assertEqual(classify("Breaking changes to CLI")["impact"], "不相容變更")
        self.assertEqual(classify("Price increase in ChatGPT")["impact"], "價格異動")
        self.assertEqual(classify("Model retired")["impact"], "退役與停用")
        self.assertEqual(classify("Bug fixes")["kind"], "問題修正")
        self.assertFalse(classify("ChatGPT for iOS")["impact"])

    def test_release_settings_are_taken_from_highlights(self):
        body = b"AGENTS.md and config.toml; features.tui_workspace"
        releases = sync.parse_rss(RSS.replace(b"Windows and MCP fixes", body))
        self.assertEqual(releases["github-release-42"]["settings"], ["config.toml", "AGENTS.md", "功能旗標"])
        self.assertNotIn("settings", sync.parse_rss(RSS.replace(b"Windows", b"New features."))["github-release-42"])

    def test_bad_sources_do_not_replace_data(self):
        for bad in [b"<rss/>", RSS.replace(b"learn.chatgpt.com", b"other.invalid")]:
            with self.assertRaises(ValueError):
                sync.combine(bad, HELP)
        with self.assertRaises(ValueError):
            sync.combine(RSS, b"<html>temporarily unavailable</html>")
        with self.assertRaises(ValueError):
            sync.validate([])
        with self.assertRaises(ValueError):
            sync.decode_archive("window.CHANGELOG = alert(1);")

    @patch("scripts.sync.download")
    def test_previous_pages_archive(self, get):
        get.side_effect = HTTPError(sync.SITE, 404, "Not Found", {}, None)
        self.assertEqual(sync.published_history(), [])
        get.side_effect = HTTPError(sync.SITE, 503, "Unavailable", {}, None)
        with self.assertRaises(HTTPError):
            sync.published_history()
        get.side_effect = None
        get.return_value = sync.ARCHIVE.read_bytes()
        self.assertGreater(len(sync.published_history()), 0)

    def test_revisions_preserve_copy_and_separate_sources(self):
        rows = sync.combine(RSS, HELP)
        row = rows["codex-chat"]
        row.update(summary="校訂過的繁中摘要", pending=False)
        new = sync.combine(RSS, HELP.replace(b"one place</h2>", b"one place</h2><p>new text</p>"))
        result = sync.merge(list(rows.values()), new)
        updated = next(x for x in result if x["id"] == "codex-chat")
        self.assertEqual(updated["summary"], row["summary"])
        self.assertEqual(updated["revisions"][0]["changes"], ["說明中心 · 新增內文"])
        self.assertEqual(sync.merge(result, new), result)
        new["codex-chat"]["date"] = "2026-12-13"
        changed = next(x for x in sync.merge(result, new) if x["id"] == "codex-chat")
        self.assertEqual(changed["published"], "2026-12-14")
        self.assertEqual(len(changed["revisions"]), 2)
        self.assertEqual(sync.fingerprint("a <b>b</b>"), sync.fingerprint(" a  b "))

    def test_platform_highlights(self):
        text = "Windows WSL2 Mac and Linux<h2>Changelog</h2>Ubuntu"
        cli = sync.entry("v1", "2026-01-01", "Codex CLI 1.0.0", text)
        self.assertEqual(cli["platforms"], ["Windows", "macOS", "WSL", "Linux"])
        cli = sync.entry("v2", "2026-01-01", "Codex CLI 1.1.0", "<h2>Changelog</h2>Windows")
        self.assertEqual(cli["platforms"], [])

    def test_quality_and_coverage(self):
        incoming = sync.combine(RSS, HELP)
        previous = list(incoming.values())
        for field, value in [("date", "2999-01-01"), ("version", ""), ("summary", " "),
                             ("summary", "默认设置"), ("summary", "軟件")]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                sync.validate([dict(previous[0], **{field: value})])
        with self.assertRaises(ValueError):
            sync.validate([previous[0], dict(previous[0], id="other", original="Another CLI version")])
        with self.assertRaises(ValueError):
            sync.check_coverage(previous, {k: v for k, v in incoming.items() if not v["version"]})
        with self.assertRaises(ValueError):
            sync.combine(RSS.replace(b"codex-chat", b"github-release-42"), HELP)
        with self.assertRaises(ValueError):
            sync.combine(RSS.replace(b"Windows and MCP fixes", b""), HELP)

    def test_cli_window_rolls_independently_of_older_announcements(self):
        incoming = sync.combine(RSS, HELP)
        incoming["older-news"] = sync.entry("older-news", "2025-05-19", "Codex news", "Codex")
        for i in range(4):
            uid = f"release-{i}"
            incoming[uid] = sync.entry(uid, f"2026-08-{20 + i}", f"Codex CLI Release: 1.0.{i}", "CLI")
        incoming["release-0"].update(summary="保留已校訂的舊版摘要", pending=False)
        previous, _ = sync.proposed_changes([], incoming)

        del incoming["release-0"], incoming["release-1"]
        incoming["latest"] = sync.entry("latest", "2026-12-15", "Codex CLI Release: 1.2.4", "CLI")
        sync.check_coverage(previous, incoming)
        candidate, changes = sync.proposed_changes(previous, incoming)
        self.assertEqual(changes, 1)
        self.assertEqual(candidate[1:], previous)

        # After approval the archive continues to grow beyond the RSS window.
        del incoming["release-2"], incoming["release-3"]
        sync.check_coverage(candidate, incoming)
        self.assertEqual(sync.proposed_changes(candidate, incoming), (candidate, 0))

    def test_sparse_cli_links_preserve_archived_releases(self):
        incoming = sync.combine(RSS, HELP)
        for i in range(4):
            uid = f"release-{i}"
            incoming[uid] = sync.entry(uid, f"2026-09-0{i + 1}", f"Codex CLI Release: 1.0.{i}",
                                       "<h2>Bug Fixes</h2>Windows and config.toml")
        incoming["release-0"].update(summary="已校訂的舊版摘要", pending=False)
        previous, _ = sync.proposed_changes([], incoming)

        # Older releases survive as isolated links, interspersed with missing versions.
        del incoming["release-1"], incoming["release-3"]
        for uid in ("release-0", "release-2"):
            old = incoming[uid]
            incoming[uid] = sync.entry(uid, old["date"], old["original"], CLI_LINK)
        sync.check_coverage(previous, incoming)
        self.assertEqual(sync.proposed_changes(previous, incoming), (previous, 0))

        # A link with a corrected date still carries useful metadata.
        incoming["release-0"]["date"] = "2026-08-31"
        candidate, changes = sync.proposed_changes(previous, incoming)
        self.assertEqual(changes, 1)
        revised = next(x for x in candidate if x["id"] == "release-0")
        self.assertEqual(revised["revisions"][-1]["changes"], ["日期由「2026-09-01」改為「2026-08-31」"])

    def test_cli_link_with_additional_notes_is_a_real_release(self):
        incoming = sync.combine(RSS, HELP)
        incoming["first"] = sync.entry("first", "2026-09-01", "Codex CLI 1.0.0", "Windows")
        incoming["first"].update(summary="已校訂的舊版摘要", pending=False)
        incoming["middle"] = sync.entry("middle", "2026-09-03", "Codex CLI 1.0.3", "CLI")
        previous, _ = sync.proposed_changes([], incoming)
        incoming["first"] = sync.entry("first", "2026-09-01", "Codex CLI 1.0.0",
                                       CLI_LINK + "<h2>Bug Fixes</h2>Linux")
        candidate, changes = sync.proposed_changes(previous, incoming)
        self.assertEqual(changes, 1)
        updated = next(x for x in candidate if x["id"] == "first")
        self.assertEqual(updated["platforms"], ["Linux"])
        self.assertEqual(updated["summary"], "已校訂的舊版摘要")
        self.assertEqual(len(updated["revisions"]), 1)

        del incoming["middle"]
        with self.assertRaisesRegex(ValueError, r"1\.0\.3"):
            sync.check_coverage(previous, incoming)

    def test_cli_links_cannot_replace_the_entire_feed(self):
        body = f"<![CDATA[{CLI_LINK}]]>".encode()
        incoming = sync.combine(RSS.replace(b"Windows and MCP fixes", body), HELP)
        with self.assertRaisesRegex(ValueError, "CLI"):
            sync.check_coverage([], incoming)

    def test_new_cli_link_is_still_proposed(self):
        incoming = sync.combine(RSS, HELP)
        previous, _ = sync.proposed_changes([], incoming)
        incoming["new"] = sync.entry("new", "2026-12-15", "Codex CLI Release: 1.2.4", CLI_LINK)
        sync.check_coverage(previous, incoming)
        candidate, changes = sync.proposed_changes(previous, incoming)
        self.assertEqual(changes, 1)
        self.assertEqual(candidate[0]["version"], "1.2.4")
        self.assertTrue(candidate[0]["pending"])

    def test_cli_gaps_still_block_sync(self):
        incoming = sync.combine(RSS, HELP)
        incoming["first"] = sync.entry("first", "2026-12-10", "Codex CLI Release: 1.2.0", "CLI")
        incoming["middle"] = sync.entry("middle", "2026-12-12", "Codex CLI Release: 1.2.1", "CLI")
        previous = list(incoming.values())
        for uid in ("middle", "github-release-42"):
            with self.subTest(missing=uid):
                with self.assertRaises(ValueError) as error:
                    sync.check_coverage(previous, {k: v for k, v in incoming.items() if k != uid})
                self.assertEqual(str(error.exception), "來源缺少已有的 CLI 版本 " + incoming[uid]["version"])

        # A changed title can make a known release look like ordinary news.
        incoming["first"] = sync.entry("first", "2026-12-10", "Release notes", "Codex")
        with self.assertRaisesRegex(ValueError, r"CLI 版本 1\.2\.0"):
            sync.check_coverage(previous, incoming)

    def test_source_shrinkage_still_blocks_sync(self):
        incoming = sync.combine(RSS, HELP)
        for is_help, source in [(False, "官方日誌"), (True, "說明中心")]:
            lost = sync.entry("lost", "2026-01-01", "Previous change", "Codex", is_help)
            with self.subTest(source=source), self.assertRaisesRegex(ValueError, source):
                sync.check_coverage([*incoming.values(), lost], incoming)

    def test_real_archive_and_feed(self):
        archive = sync.read_archive(sync.ARCHIVE)
        rows = archive["items"]
        self.assertEqual(rows, sorted(rows, key=lambda row: row["date"], reverse=True))
        self.assertTrue(any(x["products"] == ["ChatGPT"] for x in rows))
        self.assertTrue(any(x["products"] == ["Codex"] for x in rows))
        self.assertTrue(any(len(x["products"]) == 2 for x in rows))
        with self.assertRaises(ValueError):
            sync.validate(rows + [rows[0]])
        with TemporaryDirectory() as tmp:
            feed = Path(tmp) / "feed.xml"
            sync.write_feed(feed, rows)
            links = [e.text for e in ET.parse(feed).findall("channel/item/link")]
            self.assertEqual(links, [sync.SITE + "#" + x["id"] for x in rows[:50]])
            archive = Path(tmp) / "updates.js"
            sync.write_archive(archive, rows)
            self.assertEqual(sync.read_archive(archive)["items"], rows)


if __name__ == "__main__":
    unittest.main()
