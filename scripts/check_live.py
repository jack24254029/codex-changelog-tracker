"""Check that Pages serves the approved archive, front end and all five RSS feeds."""
from sync import ARCHIVE, FEEDS, ROOT, SITE, decode_archive, download, read_archive


def verify():
    for name in ["index.html", "assets/style.css", "feed.xml", *[f"feed-{key}.xml" for key in FEEDS],
                 *[f"assets/{p.name}" for p in (ROOT / "assets").glob("*.js") if p.name != "updates.js"]]:
        if download(SITE + name) != (ROOT / "dist" / name).read_bytes():
            raise ValueError(f"正式站檔案與核准版本不符 {name}")
    live = decode_archive(download(SITE + "assets/updates.js").decode())
    if live["items"] != read_archive(ARCHIVE)["items"] or not live.get("checked"):
        raise ValueError("正式站資料或檢查時間異常")
    print(f"正式站 {len(live['items'])} 則、前端檔案及五份 RSS 比對通過")


if __name__ == "__main__":
    verify()
