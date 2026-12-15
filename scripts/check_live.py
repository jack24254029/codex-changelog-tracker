"""Check that Pages serves the approved archive, front end and all five RSS feeds."""
import resets
from sync import ARCHIVE, FEEDS, ROOT, SITE, decode_archive, download, read_archive


def verify():
    for name in ["index.html", "assets/style.css", "feed.xml", *[f"feed-{key}.xml" for key in FEEDS],
                 *[f"assets/{p.name}" for p in (ROOT / "assets").glob("*.js") if p.name != "updates.js"]]:
        if download(SITE + name) != (ROOT / "dist" / name).read_bytes():
            raise ValueError(f"正式站檔案與核准版本不符 {name}")
    live = decode_archive(download(SITE + "assets/updates.js").decode())
    if live["items"] != read_archive(ARCHIVE)["items"] or not live.get("checked"):
        raise ValueError("正式站資料或檢查時間異常")
    status = live.get("resetStatus")
    if not status or not isinstance(status.get("failed"), bool):
        raise ValueError("正式站缺少重置來源的獨立檢查狀態")
    resets.timestamp(status["checked"])
    print(f"重置快照 {len(resets.read()['items'])} 筆，來源檢查時間 {status['checked']}")
    print(f"正式站 {len(live['items'])} 則、前端檔案及五份 RSS 比對通過")


if __name__ == "__main__":
    verify()
