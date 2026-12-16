"""Build a static archive from the public OpenAI changelog and ChatGPT release notes."""

import argparse
import hashlib
import json
import re
import shutil
from datetime import UTC, datetime, timedelta
from html import unescape
from email.utils import format_datetime, parsedate_to_datetime
from html.parser import HTMLParser
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

if __package__:
    from . import resets
else:
    import resets

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "assets/updates.js"
PREFIX = "window.CHANGELOG = "
LEARN = "https://learn.chatgpt.com/docs/changelog"
HELP = "https://help.openai.com/en/articles/6825453-chatgpt-release-notes"
SITE = "https://jack24254029.github.io/codex-changelog-tracker/"
START = "2026-11-01"
# Two announcements use different titles across the two official publications.
ALIASES = {
    ("2026-12-14", "Skydive in ChatGPT for Mac"): "codex-2026-12-14-skydive",
    ("2026-11-17", "GPT-6.2 Astra and Sol in ChatGPT Work and Codex"): "codex-gpt-62-astra",
}
TOPICS = ("CLI", "桌面版", "行動版", "模型", "整合工具", "功能更新", "服務公告")
TERMS = re.compile(
    r"\b(?:GPT[-‑]\d+(?:\.\d+)?(?:[- ](?:Astra|Sol|Terra|Luna|Codex))?|macOS|Windows|"
    r"Linux|iOS|Android|GitHub|GitLab|Slack|Gmail|Chrome|Cloud|IDE|MCP|API|WSL|"
    r"Bedrock|Vertex AI|Work|Plus|Pro|Business|Enterprise|Edu|Voice|Images|Space|"
    r"Skydive|WebRTC|Markdown|PDF|SSH|Vim|CSV|Mermaid|Appshots|ZIP)\b", re.I
)


TAG_PATTERNS = {
    "MCP": r"(?<![A-Za-z])MCP(?![A-Za-z])", "Skills": r"\bskills?\b|技能",
    "Hooks": r"\bhooks?\b|掛鉤", "Windows": r"Windows|WSL", "WSL": r"\bWSL\b",
    "macOS": r"\bMac(?:OS)?\b|Finder", "Linux": r"\bLinux\b|Ubuntu|Fedora",
    "iOS": r"iOS|iPad|iPhone", "Android": r"Android", "IDE": r"\bIDE\b|VS Code|Cursor|Zed",
    "Git": r"\bGit\b|GitHub|工作樹|worktree|合併請求", "GitHub": r"GitHub",
    "API": r"\bAPI\b", "外掛": r"外掛|plugin", "語音": r"語音|聽寫|voice",
    "自動化": r"自動化|排程|automation", "雲端": r"雲端|\bCloud\b|Bedrock|Vertex AI",
    "代理程式": r"代理程式|agents?\b", "用量": r"額度|點數|用量|usage|credits",
}


def annotate(item):
    """Classify the published summary, not mentions buried in upstream commit lists."""
    headline = " ".join([item["original"], item["title"]])
    text = " ".join([headline, item["summary"], *item["points"]])
    item["tags"] = [tag for tag, pattern in TAG_PATTERNS.items() if re.search(pattern, text, re.I)]
    impact = ""
    if re.search(r"停用|退役|棄用|移除舊版|淘汰|結束研究預覽|retir|deprecat|removed|discontinu", headline, re.I):
        impact = "退役與停用"
    elif re.search(r"breaking changes?|不相容變更|破壞性變更", text, re.I):
        impact = "不相容變更"
    elif re.search(r"漲價|降價|費率調整|價格.{0,8}(?:低|高|調整)|pricing changes?|price (?:cut|increase)", text, re.I):
        impact = "價格異動"
    elif re.search(r"安全性更新|security update|CVE-\d", text, re.I):
        impact = "安全性更新"
    elif re.search(r"共用使用額度|共用額度", text):
        impact = "用量調整"
    elif re.search(r"Ultrafast|模型供應商", headline, re.I) and item["topic"] == "模型":
        impact = "模型變更"
    elif (item["topic"] == "模型" and re.search(r"登場|推出|新增|發布|加入|登上|introducing|in (?:ChatGPT|Codex|Work)", headline, re.I)):
        impact = "模型發布"
    elif re.search(r"預設模型|模型.{0,8}預設|default model", headline, re.I):
        impact = "模型變更"
    item["impact"] = impact
    if re.search(r"修正|修復|修補|bug fix", item["title"], re.I):
        kind = "問題修正"
    elif re.search(r"改善|改進|縮短|提升|加快|優化", item["title"]):
        kind = "改善"
    elif item["topic"] == "服務公告" or item["pending"] or item["title"] == "Codex CLI " + item["version"]:
        kind = "版本與公告"
    else:
        kind = "功能與變更"
    item["kind"] = kind
    return item


def download(url):
    request = Request(url, headers={"User-Agent": "Codex-Changelog-Tracker/1.0"})
    with urlopen(request, timeout=35) as response:
        raw = response.read(16_000_001)
    if len(raw) > 16_000_000:
        raise ValueError("來源超過 16 MB，請檢查格式")
    return raw


def classify(title, text, help_article=False):
    if title.startswith("Codex CLI"):
        return ["Codex"], "CLI"
    if title.lower() == "codex app":
        return ["Codex"], "桌面版"
    if title == "ChatGPT for iOS":
        return ["ChatGPT", "Codex"], "行動版"
    products = []
    if help_article or re.search(r"\bChatGPT\b|\bWork\b", title, re.I):
        products.append("ChatGPT")
    if re.search(r"\bCodex\b", title + " " + text, re.I) or (not products and not help_article):
        products.append("Codex")
    for pattern, topic in [
        ("deprecat|retir|removed|usage|credits", "服務公告"),
        ("iOS|mobile|Android", "行動版"),
        ("desktop|macOS|Windows|Mac |Linux", "桌面版"),
        ("GPT[-‑][0-9]|model", "模型"),
        ("plugin|GitHub|integration|MCP|extension", "整合工具"),
    ]:
        if re.search(pattern, title, re.I):
            return products, topic
    return products, "功能更新"


def fingerprint(text):
    # Compare readable sections independently. Ignore markup and contributor lists.
    sections = {"內文": ""}
    labels = {"new features": "新功能", "bug fixes": "問題修正", "chores": "維護",
              "documentation": "文件", "configuration and api updates": "設定與 API"}
    parts = re.split(r"<h2\b[^>]*>(.*?)</h2>", text, flags=re.S | re.I)
    sections["內文"] = parts[0]
    for heading, body in zip(parts[1::2], parts[2::2]):
        name = labels.get(heading.strip().lower(), "內文")
        sections[name] = sections.get(name, "") + " " + heading + " " + body
    result = {}
    for name, body in sections.items():
        plain = " ".join(unescape(re.sub(r"<[^>]+>", " ", body)).split())
        if plain:
            result[name] = hashlib.sha256(plain.encode()).hexdigest()
    return result


CLI_LINK_ONLY = fingerprint("See the full release notes on GitHub.")


def is_cli_link_only(item):
    # Match the whole normalized body, never a link embedded in actual notes.
    return bool(item["version"]) and item.get("sources", {}).get("官方日誌") == CLI_LINK_ONLY


def track_changes(old, fresh):
    previous = old.get("sources", {})
    changes = []
    for field, label in (("original", "標題"), ("date", "日期"), ("help", "說明中心標題")):
        if field in old and field in fresh and old[field] != fresh[field]:
            changes.append(f"{label}由「{old[field]}」改為「{fresh[field]}」")
    for source, after in fresh["sources"].items():
        if source not in previous:
            continue
        before = previous[source]
        for key in sorted(before.keys() | after.keys()):
            if before.get(key) != after.get(key):
                action = "新增" if key not in before else "移除" if key not in after else "修改"
                changes.append(f"{source} · {action}{key}")
    fresh["sources"] = previous | fresh["sources"]
    history = old.get("revisions", [])
    if changes:
        history = [*history, {"detected": datetime.now(UTC).isoformat(timespec="minutes"), "changes": changes}]
    if history:
        fresh.update(published=old.get("published", old["date"]), revisions=history)


def entry(uid, date, original, text, is_help=False):
    products, topic = classify(original, text, is_help)
    tags = list(dict.fromkeys(TERMS.findall(original + " " + text)))[:5]
    version = re.search(r"Codex CLI(?: Release)?:?\s+v?(\d+(?:\.\d+){1,3})\b", original)
    version = version[1] if version else ""
    title = f"Codex CLI {version}" if version else f"{topic}｜{original}"
    if tags:
        summary = "本次公告提及 " + "、".join(tags) + "。完整內容請參閱官方原文。"
    else:
        summary = "官方已發布更新，繁中摘要待補。"
    item = dict(id=uid, date=date, products=products, topic=topic, original=original,
                version=version, title=title, summary=summary, points=[], pending=True)
    item["sources"] = {"說明中心" if is_help else "官方日誌": fingerprint(text)}
    if version:
        # Use the highlights, excluding HTML attributes and the raw contributor list.
        highlight = text.split("<h2>Changelog</h2>")[0]
        plain = unescape(re.sub(r"<[^>]*>", " ", highlight))
        platforms = {"Windows": r"\bWindows\b", "macOS": r"\bmacOS\b|\bMac\b",
                     "WSL": r"\bWSL2?\b", "Linux": r"\b(?:Linux|Ubuntu|Fedora)\b"}
        item["platforms"] = [k for k, pattern in platforms.items() if re.search(pattern, plain, re.I)]
        setting_terms = {"config.toml": r"\bconfig\.toml\b", "AGENTS.md": r"\bAGENTS\.md\b",
                         "功能旗標": r"\bfeatures\.\w+|/experimental\b|\bexperimental flags?\b"}
        settings = [key for key, pattern in setting_terms.items() if re.search(pattern, text, re.I)]
        if settings:
            item["settings"] = settings
    if is_help:
        item["help"] = original
    if version and re.fullmatch(r"\d+\.\d+\.\d+", version):
        if re.match(r"^<h2>Changelog</h2>|^<h2>Chores</h2>\s*(?:<\w+>\s*)+(?:No verified|Release highlights could not)", text):
            item["summary"] = "官方未列出更新細節，可前往 GitHub 查看這個版本的程式碼差異。"
            item["pending"] = False
    return item


def parse_rss(raw):
    items = {}
    for node in ET.fromstring(raw).findall("channel/item"):
        title = node.findtext("title", "").strip()
        url = urlsplit(node.findtext("link", ""))
        uid = url.fragment
        if (not title or url.hostname not in ("developers.openai.com", "learn.chatgpt.com")
                or not re.fullmatch(r"[\w-]+", uid, re.ASCII)):
            raise ValueError("RSS 標題或連結格式異常")
        date = parsedate_to_datetime(node.findtext("pubDate")).date().isoformat()
        text = node.findtext("{*}encoded", "")
        # CLI release HTML includes a large list of contributor links after the notes.
        text = text.split("<h2>Changelog</h2>")[0] or text
        if uid in items or not text.strip():
            raise ValueError(f"重複 RSS 或缺少公告內容 {uid}")
        items[uid] = entry(uid, date, title, text)
    if not items or not any(x["version"] for x in items.values()):
        raise ValueError("找不到 Codex CLI 更新，請確認 RSS")
    return items


class ReleaseNotes(HTMLParser):
    """Collect headings and their public text, including headings with inline markup."""

    def __init__(self):
        super().__init__()
        self.heading = None
        self.sections = []
        self.ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.ignored += 1
        elif tag in ("h1", "h2"):
            self.heading = tag
            self.sections.append((tag, [], []))

    def handle_data(self, data):
        if self.sections and not self.ignored:
            self.sections[-1][1 if self.heading else 2].append(data)

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.ignored -= 1
        elif tag == self.heading:
            self.heading = None


def slug(title):
    return re.sub("[^a-z0-9]+", "-", title.lower()).strip("-")


def combine(raw_rss, raw_help):
    items = parse_rss(raw_rss)
    index = {(x["date"], slug(x["original"])): x["id"] for x in items.values()}
    page = ReleaseNotes()
    page.feed(raw_help.decode("utf-8"))
    date = None
    matched = 0
    for tag, heading, body in page.sections:
        title = " ".join("".join(heading).split())
        if tag == "h1":
            try:
                date = datetime.strptime(title, "%B %d, %Y").date().isoformat()
            except ValueError:
                date = None
            if date and date < START:
                break
        elif date and title:
            matched += 1
            key = (date, slug(title))
            uid = ALIASES.get((date, title)) or index.get(key) or f"help-{date}-{key[1]}"
            if uid in items:
                if "help" in items[uid]:
                    raise ValueError(f"說明中心公告重複 {uid}")
                items[uid]["help"] = title
                items[uid]["sources"]["說明中心"] = fingerprint(" ".join(body))
                if "ChatGPT" not in items[uid]["products"]:
                    items[uid]["products"].insert(0, "ChatGPT")
            else:
                items[uid] = entry(uid, date, title, " ".join(body), True)
    if not matched:
        raise ValueError("找不到 ChatGPT 公告，請確認說明中心格式")
    return items


def decode_archive(raw):
    if not raw.startswith(PREFIX):
        raise ValueError("檔案格式錯誤")
    archive = json.loads(raw.removeprefix(PREFIX).strip().removesuffix(";"))
    validate(archive["items"])
    return archive


def read_archive(path):
    return decode_archive(path.read_text(encoding="utf-8"))


def published_history():
    # A scheduled Pages deployment doesn't write to main. Read the last archive
    # as JSON only, so entries remain available after falling out of the RSS feed.
    try:
        raw = download(SITE + "assets/updates.js")
    except HTTPError as error:
        if error.code == 404:
            return []
        raise
    return decode_archive(raw.decode("utf-8"))["items"]


def validate(items):
    ids, versions, titles = set(), set(), set()
    tomorrow = (datetime.now(UTC) + timedelta(days=1)).date().isoformat()
    for x in items:
        key = x["id"]
        if not re.fullmatch(r"[\w-]+", key, re.ASCII) or key in ids:
            raise ValueError(f"識別碼重複或格式錯誤 {key}")
        ids.add(key)
        datetime.strptime(x["date"], "%Y-%m-%d")
        if not "2022-01-01" <= x["date"] <= tomorrow or len(x["date"]) != 10:
            raise ValueError(f"公告日期異常 {key}")
        title = (x["date"], x["original"].strip().casefold())
        if title in titles or (x["version"] and x["version"] in versions):
            raise ValueError(f"標題或版本重複 {key}")
        titles.add(title)
        versions.add(x["version"])
        if x["topic"] == "CLI" and not x["version"]:
            raise ValueError(f"缺少 CLI 版本 {key}")
        if x["version"] and not re.fullmatch(r"\d+(?:\.\d+){1,3}", x["version"]):
            raise ValueError(f"版本格式錯誤 {key}")
        if (not x["products"] or set(x["products"]) - {"Codex", "ChatGPT"}
                or x["topic"] not in TOPICS or not x["original"]
                or not x["title"].strip() or not x["summary"].strip() or not isinstance(x["points"], list)
                or not isinstance(x["pending"], bool)):
            raise ValueError(f"內容格式錯誤 {key}")
        copy = " ".join([x["title"], x["summary"], *x["points"]])
        bad = re.search(r"设置|默认|发布|用户|软件|问题|修复|开发|优化|数据|网络|軟件|默認|文件夾|數據庫|代碼庫|用戶(?!端)|日志", copy)
        if bad or ("摘要待補" in copy and not x["pending"]):
            raise ValueError(f"請檢查繁中用語或待補標記 {key} {bad[0] if bad else ''}")
    if not ids:
        raise ValueError("沒有可發布的資料")


def check_coverage(previous, incoming):
    """Detect truncated sources and dropped CLI entries within the observed date window."""
    validate(list(incoming.values()))
    for source in ("官方日誌", "說明中心"):
        old = [x for x in previous if source in x.get("sources", {})]
        new = [x for x in incoming.values() if source in x.get("sources", {})]
        if source == "官方日誌":
            # Old links can remain in the RSS long after adjacent releases roll off.
            cli = [x for x in new if x["version"]]
            dates = [x["date"] for x in cli if not is_cli_link_only(x)]
            if not dates:
                raise ValueError("找不到含公告內容的 Codex CLI 更新，請確認 RSS")
            floor = min(dates)
            versions = {x["id"]: x["version"] for x in cli}
            # Archived releases outside this window must not inflate the count baseline.
            old = [x for x in old if not x["version"] or x["date"] >= floor or x["id"] in incoming]
            missing = [x["version"] for x in old if x["version"] and versions.get(x["id"]) != x["version"]]
            if missing:
                raise ValueError("來源缺少已有的 CLI 版本 " + ", ".join(missing))
        if not new or len(new) < len(old) * 0.75:
            raise ValueError(f"{source} 公告數異常，請檢查擷取格式")


def merge(previous, current):
    records = {x["id"]: x.copy() for x in previous}
    # Preserve editorial copy. When a Help article later arrives via RSS, keep one card.
    by_help = {(x["date"], slug(x["help"])): x["id"] for x in previous if x.get("help")}
    for uid, row in current.items():
        fresh = row.copy()
        old = records.get(uid)
        if fresh.get("help"):
            alias = by_help.get((fresh["date"], slug(fresh["help"])))
            if alias and alias != uid:
                if uid.startswith("help-"):
                    continue
                old = records.pop(alias)
        if (old and is_cli_link_only(row) and old["version"] == row["version"]
                and "官方日誌" in old.get("sources", {})):
            # An upstream link has no evidence of edits to the archived release notes.
            fresh["sources"] = row["sources"] | {"官方日誌": old["sources"]["官方日誌"]}
            for field in ("summary", "platforms", "settings"):
                if field in old:
                    fresh[field] = old[field]
        if old and not old["pending"]:
            for field in ("title", "summary", "points", "products", "topic", "pending"):
                fresh[field] = old[field]
            if old.get("help"):
                fresh.setdefault("help", old["help"])
        if old:
            track_changes(old, fresh)
        records[uid] = fresh
    items = sorted(records.values(), key=lambda x: x["date"], reverse=True)
    validate(items)
    return items


def write_archive(path, items, stamp=None, health=None):
    validate(items)
    lines = [json.dumps(annotate(x.copy()), ensure_ascii=False) for x in items]
    stamp = stamp or datetime.now(UTC).isoformat(timespec="minutes")
    header = json.dumps({"synced": stamp, **(health or {})}, ensure_ascii=False)
    raw = PREFIX + header[:-1] + ', "items": [\n  ' + ",\n  ".join(lines) + "\n]};\n"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(raw, encoding="utf-8")
    tmp.replace(path)


FEEDS = {
    "codex": ("Codex", lambda item: "Codex" in item["products"]),
    "chatgpt": ("ChatGPT", lambda item: "ChatGPT" in item["products"]),
    "cli": ("Codex CLI", lambda item: bool(item["version"])),
    "important": ("重大更新", lambda item: bool(item["impact"])),
}


def write_feed(path, items, label="Codex 與 ChatGPT"):
    rss = ET.Element("rss", version="2.0")
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = label + " 更新日誌"
    ET.SubElement(channel, "link").text = SITE
    ET.SubElement(channel, "language").text = "zh-TW"
    ET.SubElement(channel, "description").text = "非官方繁體中文更新摘要"
    for item in items[:50]:
        node = ET.SubElement(channel, "item")
        ET.SubElement(node, "title").text = item["title"]
        ET.SubElement(node, "description").text = item["summary"]
        link = SITE + "#" + quote(item["id"])
        ET.SubElement(node, "link").text = link
        ET.SubElement(node, "guid").text = link
        date = datetime.fromisoformat(item["date"]).replace(tzinfo=UTC)
        ET.SubElement(node, "pubDate").text = format_datetime(date, usegmt=True)
    ET.indent(rss)
    ET.ElementTree(rss).write(path, encoding="utf-8", xml_declaration=True)


def proposed_changes(current, incoming):
    """Ignore timestamps, but include additions, corrected records and merged IDs."""
    before = {x["id"]: x for x in current}
    after = {x["id"]: annotate(x.copy()) for x in merge(current, incoming)}
    changes = sum(before.get(uid) != after.get(uid) for uid in before.keys() | after.keys())
    return list(after.values()), changes


def prepare_review(items, incoming, directory):
    candidate, changes = proposed_changes(items, incoming)
    checked = datetime.now(UTC).isoformat(timespec="minutes")
    if changes:
        directory.mkdir(parents=True, exist_ok=True)
        write_archive(directory / "updates.js", candidate, checked)
        write_feed(directory / "feed.xml", candidate)
    print(f"官方來源檢查完成，{changes} 筆變更待審核")
    return {"checked": checked, "awaiting": changes}


def last_reset_check():
    # Health is published separately from the approved data snapshot.
    try:
        raw = download(SITE + "assets/updates.js")
        status = decode_archive(raw.decode("utf-8")).get("resetStatus", {})
        return {key: value for key in ("checked", "retryAt")
                if (value := status.get(key)) and resets.timestamp(value)}
    except (OSError, HTTPException, ValueError, TypeError, KeyError, AttributeError, OverflowError, RecursionError):
        return {}


def review_sources(items, incoming, directory, previous):
    health = prepare_review(items, incoming, directory)
    status = resets.review(resets.read(), directory, previous)
    health["resetStatus"] = status
    if status["awaiting"] and not health["awaiting"]:
        # A reset-only change must leave the approved archive and RSS byte-identical.
        shutil.copyfile(ARCHIVE, directory / ARCHIVE.name)
        shutil.copyfile(ROOT / "feed.xml", directory / "feed.xml")
    elif health["awaiting"] and not status["awaiting"]:
        shutil.copyfile(resets.ARCHIVE, directory / resets.ARCHIVE.name)
    return health


def build_site(target, items, stamp, health=None):
    resets.read()
    (target / "assets").mkdir(parents=True, exist_ok=True)
    items = [annotate(x.copy()) for x in items]
    write_archive(target / "assets/updates.js", items, stamp, health)
    write_feed(target / "feed.xml", items)
    for key, (label, test) in FEEDS.items():
        write_feed(target / f"feed-{key}.xml", [x for x in items if test(x)], label)
    files = ["index.html", "manifest.webmanifest", "assets/style.css", "assets/app.js",
             "assets/reader.js", "assets/guide.js", "assets/personal.js", "assets/upgrade.js",
             "assets/stats.js", "assets/reset-data.js", "assets/resets.js", "assets/site.js", "assets/skyline.svg",
             "assets/mark.svg", "assets/icon-192.png", "assets/icon-512.png"]
    for file in files:
        shutil.copyfile(ROOT / file, target / file)
    # Give each published snapshot an immutable, project-specific offline cache.
    files.append("assets/updates.js")
    digest = hashlib.sha256()
    for file in files:
        digest.update((target / file).read_bytes())
    worker = (ROOT / "sw.js").read_text(encoding="utf-8")
    worker = worker.replace("/*BUILD_ID*/'dev'", json.dumps(digest.hexdigest()[:20]))
    worker = worker.replace("/*SHELL_FILES*/[]", json.dumps(files))
    (target / "sw.js").write_text(worker, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="從 OpenAI 同步")
    parser.add_argument("--retain-published", action="store_true", help="保留前一次 Pages 發布的紀錄")
    parser.add_argument("--build", action="store_true", help="產生 Pages 部署目錄")
    parser.add_argument("--review", action="store_true", help="比對上游並將提案與已審核網站分開")
    args = parser.parse_args()
    if args.review and (args.refresh or not args.build):
        parser.error("--review 需要 --build 且不可搭配 --refresh")
    archive = read_archive(ARCHIVE)
    items = archive["items"]
    health = None
    if args.review:
        incoming = combine(download(LEARN + "/rss.xml"), download(HELP))
        check_coverage(items, incoming)
        health = review_sources(items, incoming, ROOT / ".cache/proposal", last_reset_check())
    if args.retain_published:
        if not args.refresh:
            parser.error("--retain-published 必須搭配 --refresh")
        local = {x["id"]: x for x in items}
        items += [x for x in published_history() if x["id"] not in local]
    if args.refresh:
        fresh = combine(download(LEARN + "/rss.xml"), download(HELP))
        check_coverage(items, fresh)
        items = merge(items, fresh)
        write_archive(ARCHIVE, items)
    if not args.review:
        write_feed(ROOT / "feed.xml", items)
    if args.build:
        build_site(ROOT / "dist", items, read_archive(ARCHIVE)["synced"], health)
    print(f"共 {len(items)} 則，待補摘要 {sum(x['pending'] for x in items)} 則")


if __name__ == "__main__":
    main()
