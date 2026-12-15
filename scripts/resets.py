"""Keep Codex Resets observations separate from the first-party changelog."""

import hashlib
import json
import re
import time
from datetime import UTC, datetime, timedelta
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "assets/reset-data.js"
CACHE = ROOT / ".cache/reset-http.json"
BASE = "https://codex-resets.com/api/v1/"
PREFIX = "window.CODEX_RESETS = "
TYPES = ("regular", "banked")
LIMIT = 4_000_000


def timestamp(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)", value):
        raise ValueError("缺少有效時區或時間")
    return datetime.fromisoformat(value).astimezone(UTC)


def iso(value):
    return value.isoformat(timespec="seconds").replace("+00:00", "Z")


def validate_record(row, scheduled=False):
    if not isinstance(row["id"], str) or not re.fullmatch(r"[\w-]{1,128}", row["id"], re.ASCII):
        raise ValueError("重置識別碼異常")
    if row["reset_type"] not in TYPES or row.get("category", row["reset_type"]) not in TYPES:
        raise ValueError("未知的重置類型")
    if timestamp(row["announced_at"]) > datetime.now(UTC) + timedelta(minutes=10):
        raise ValueError("公告時間尚未到達")
    source = row["source"]
    if source["type"] not in ("x_post", "observed"):
        raise ValueError("未知的重置來源")
    if source["type"] == "x_post" or "url" in source:
        if not re.fullmatch(r"https://x\.com/thsottiaux/status/[0-9]+", source.get("url", "")):
            raise ValueError("來源連結異常")
    if scheduled:
        if row["scheduled_for"] is not None:
            timestamp(row["scheduled_for"])
    if not re.fullmatch("[a-f0-9]{64}", row["fingerprint"]):
        raise ValueError("缺少內容指紋")
    for field in ("summary", "scope", "expiry", "related"):
        if field in row and (not isinstance(row[field], str) or not row[field].strip()):
            raise ValueError("重置註解異常")
    if "related" in row and not re.fullmatch(r"[\w-]+", row["related"], re.ASCII):
        raise ValueError("相關文章識別碼異常")


def normalize(raw, scheduled=False):
    source = raw["source"]
    if source["type"] == "x_post" and source["author"] != "thsottiaux":
        raise ValueError("未知的貼文作者")
    if not isinstance(raw["text"], str) or not raw["text"].strip():
        raise ValueError("缺少重置說明")
    record = {key: raw[key] for key in ("id", "reset_type", "announced_at")}
    record["source"] = {k: source[k] for k in ("type", "url") if k in source}
    record["fingerprint"] = hashlib.sha256(" ".join(raw["text"].split()).encode()).hexdigest()
    if scheduled:
        if raw["status"] != "scheduled":
            raise ValueError("預告狀態異常")
        record["scheduled_for"] = raw["scheduled_for"]
    validate_record(record, scheduled)
    return record


def validate(archive):
    timestamp(archive["snapshot"])
    if not isinstance(archive["items"], list):
        raise ValueError("重置清單格式異常")
    ids = set()
    for row in archive["items"]:
        validate_record(row)
        if row["id"] in ids:
            raise ValueError("重複的重置紀錄")
        ids.add(row["id"])
    if archive["scheduled"] is not None:
        validate_record(archive["scheduled"], True)
        if archive["scheduled"]["id"] in ids:
            raise ValueError("預告已經列入歷史")
    return archive


def decode(raw):
    if not raw.startswith(PREFIX):
        raise ValueError("重置資料格式錯誤")
    return validate(json.loads(raw.removeprefix(PREFIX).strip().removesuffix(";")))


def read(path=ARCHIVE):
    return decode(path.read_text(encoding="utf-8"))


def write(path, archive):
    validate(archive)
    head = json.dumps({k: archive[k] for k in ("snapshot", "scheduled")}, ensure_ascii=False)
    lines = [json.dumps(row, ensure_ascii=False) for row in archive["items"]]
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(PREFIX + head[:-1] + ', "items": [\n  ' + ",\n  ".join(lines) + "\n]};\n", encoding="utf-8")


class RateLimit(Exception):
    def __init__(self, seconds):
        self.seconds = seconds


def request(path, cached, fresh):
    req = Request(BASE + path, headers={"User-Agent": "Codex-Changelog-Tracker/1.0"})
    prior = cached.get(path, {})
    if prior.get("etag") and prior.get("body"):
        req.add_header("If-None-Match", prior["etag"])
    try:
        with urlopen(req, timeout=12) as response:
            raw = response.read(LIMIT + 1)
            if len(raw) > LIMIT:
                raise ValueError("重置回應過大")
            data = json.loads(raw)
            fresh[path] = {"etag": response.headers.get("ETag"), "body": data}
            return data
    except HTTPError as error:
        if error.code == 304 and req.has_header("If-none-match"):
            fresh[path] = prior
            return prior["body"]
        if error.code == 429:
            delay = error.headers.get("Retry-After", "")
            raise RateLimit(int(delay) if delay.isdigit() and len(delay) < 10 else 3600) from error
        raise


def collect(fetch):
    def get(path):
        payload = fetch(path)
        if payload["meta"]["api_version"] != "v1":
            raise ValueError("API 版本異常")
        return payload

    status = get("status")["data"]
    entries, seen = {}, set()
    path = "resets?limit=100"
    while True:
        if path in seen or len(seen) >= 50:
            raise ValueError("分頁游標重複或超出上限")
        seen.add(path)
        page = get(path)
        if not page["data"] or not isinstance(page["data"], list):
            raise ValueError("重置清單空白")
        for raw in page["data"]:
            row = normalize(raw)
            if row["id"] in entries and entries[row["id"]] != row:
                raise ValueError("同一重置內容相互矛盾")
            entries[row["id"]] = row
        pagination = page["pagination"]
        cursor = pagination["next_cursor"]
        if pagination["has_more"] is False and cursor is None:
            break
        if pagination["has_more"] is not True or not re.fullmatch(r"[A-Za-z0-9_-]{1,1024}", cursor or ""):
            raise ValueError("重置分頁不完整")
        path = "resets?limit=100&cursor=" + cursor
    latest = normalize(status["latest_reset"])
    if (len(entries) != status["stats"]["total"] or entries.get(latest["id"]) != latest
            or timestamp(latest["announced_at"]) != max(timestamp(x["announced_at"]) for x in entries.values())):
        raise ValueError("重置狀態與歷史清單不一致")
    # active_watch is a third-party forecast. It must never become an announcement.
    notice = status["scheduled_reset"]
    scheduled = normalize(notice, True) if notice is not None else None
    if scheduled and scheduled["id"] in entries:
        raise ValueError("預告與已執行的紀錄重複")
    return sorted(entries.values(), key=lambda x: (timestamp(x["announced_at"]), x["id"]), reverse=True), scheduled


def merge(approved, rows, scheduled, stamp):
    old = {x["id"]: x for x in approved["items"]}
    if old.keys() - {x["id"] for x in rows}:
        raise ValueError("重置來源缺少已收錄紀錄")
    # Retain editorial annotations, including corrections to the provider's classification.
    merged = [old.get(row["id"], {}) | row for row in rows]
    previous = approved["scheduled"]
    if scheduled and previous and previous["id"] == scheduled["id"]:
        scheduled = previous | scheduled
    result = validate({"snapshot": stamp, "items": merged, "scheduled": scheduled})
    changes = sum(row != old.get(row["id"]) for row in merged) + int(scheduled != previous)
    return result, changes


def review(approved, directory, previous, cache=None):
    cache = cache or CACHE
    now = datetime.now(UTC)
    stamp = iso(now)
    health = {"checked": previous.get("checked", approved["snapshot"]), "failed": True, "awaiting": 0}
    if previous.get("retryAt") and timestamp(previous["retryAt"]) > now:
        return {**health, "retryAt": previous["retryAt"]}
    try:
        cached = {}
        if cache.is_file():
            try:
                cached = json.loads(cache.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                pass
        fresh = {}
        deadline = time.monotonic() + 60

        def fetch(path):
            if time.monotonic() >= deadline:
                raise TimeoutError("重置分頁逾時")
            return request(path, cached, fresh)

        rows, scheduled = collect(fetch)
        candidate, changes = merge(approved, rows, scheduled, stamp)
    except RateLimit as error:
        health["retryAt"] = iso(now + timedelta(seconds=error.seconds))
        print("重置服務要求暫停查詢，保留核准版本")
        return health
    except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError, OverflowError, RecursionError) as error:
        print(f"重置來源檢查失敗（{type(error).__name__}），保留核准版本")
        return health
    try:
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(fresh), encoding="utf-8")
    except OSError:
        print("無法寫入重置暫存，下次將重新下載")
    if changes:
        write(directory / ARCHIVE.name, candidate)
    print(f"重置來源檢查完成，{changes} 筆變更待審核")
    return {"checked": stamp, "awaiting": changes, "failed": False}
