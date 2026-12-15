# Codex 與 ChatGPT 更新日誌

[開啟繁中追蹤站](https://jack24254029.github.io/codex-changelog-tracker/) · [訂閱 RSS](https://jack24254029.github.io/codex-changelog-tracker/feed.xml)

按日期、產品與更新類型查閱繁體中文摘要，也可以搜尋 CLI 版本或關鍵字。共同公告在兩個產品篩選中都看得到，總數只算一次。展開卡片可檢視原文標題、官方連結、補充重點與分享網址。這是非官方整理，功能、方案與適用地區請以 OpenAI 公告為準。

## 資料來源與限制

- [OpenAI 合併日誌](https://learn.chatgpt.com/docs/changelog)的[公開 RSS](https://learn.chatgpt.com/docs/changelog/rss.xml)涵蓋 Codex 和部分 ChatGPT 公告，首批紀錄可回溯到 2025 年 5 月。
- 另收錄 [ChatGPT 版本紀錄](https://help.openai.com/en/articles/6825453-chatgpt-release-notes)自 2026 年 11 月起的公告。依日期及標題合併，異名的同一則公告可在 `scripts/sync.py` 的 `ALIASES` 加入對應。
- 首批 248 則已整理繁中標題和摘要，官方沒有列出內容的 CLI 版本只提供版本資訊與連結。新項目自動整理分類、版本與關鍵字並標示「摘要待補」。產品分類採規則判斷，可能需要人工調整。
- 未使用模型、付費翻譯服務或通知機器人。版面與程式自行製作，功能參考 [Claude Changelog Tracker](https://github.com/z0furu/claude-changelog-tracker)。

## 本機使用

直接以瀏覽器開啟 `index.html`。程式以相對路徑載入本機檔案，可以離線閱讀。同步與建置只用 Python 3.11 以上的標準函式庫。

```sh
# 從兩個官方來源同步，在本機產生繁中 RSS
python3 scripts/sync.py --refresh

# 離線建置 dist，驗證資料與網站
python3 scripts/sync.py --build
python3 -m unittest discover -s tests -v
node --check assets/app.js
node tests/run-browser.mjs
```

瀏覽器測試會尋找 google-chrome，也可透過 `CHROME` 指定執行檔路徑。測試使用暫存目錄，不會開啟現有瀏覽器設定檔。

## 補寫摘要

1. 在功能分支執行 `python3 scripts/sync.py --retain-published --refresh`，帶回已上線的歷史項目。
2. 編輯 `assets/updates.js` 中標記為 `"pending": true` 的項目。核對原文後調整 `products`、`topic`、`title`、`summary`、`points`，最後將 `pending` 設為 `false`。保留原始識別碼、日期、版本與英文標題。
3. 重新建置並執行測試，將資料檔和 `feed.xml` 的變更一起送 PR。後續同步會沿用已整理的摘要。

## 發布

- GitHub Pages 的來源選擇 GitHub Actions。PR 目標為 `main` 時執行離線驗證，包含 320px、390px、1440px 的 Chrome 操作測試。
- 合併至 `main` 後自動同步、測試和發布。每日排程為台灣時間 08:17，實際啟動時間依 GitHub 排程而定。亦可從 Actions 選擇 `main` 手動執行。
- 工作流程先讀取前次公開的資料檔，以保留已經離開 RSS 的文章，再合併新的官方公告。只部署 `dist/` 中的網站檔案，排程不會寫回 Git 分支。時間顯示採台灣時間，文章日期沿用官方公告。
- 載入或驗證失敗時不會部署。可在 Actions 查看失敗步驟，修正解析規則後重跑。若需復原，從可用的版本建立修復 PR。

## 閱讀與比較

- 第一次開啟以當下的清單為基準，之後新增的識別碼才會標成未讀。一般清單展開單則更新會標為已讀。在未讀清單中請手動標記，避免正在閱讀的卡片消失。閱讀狀態與收藏只存在該瀏覽器，不會跨裝置同步。
- 重大更新、標籤和週報分類依標題與摘要的關鍵字整理。可交叉使用產品、重大更新、未讀、收藏與主題標籤。週報按週一至週日分組，預設顯示台灣本週，可另挑產品與有公告的歷史週次。
- CLI 版本比較使用數字版本號，列出高於目前版本且不超過目標版本的已收錄項目，另附官方 GitHub 差異連結。

## 開發指南與分享

「篩選」中的「複製篩選網址」會把產品、日期、類型、標籤、排序、重大更新和搜尋文字放在網址片段。分享前請確認關鍵字適合公開，收藏和未讀狀態不會附上。

「開發指南」提供依本站所收錄版本產生的 npm 安裝指令、CLI 設定異動、模型公告沿革與範例。指令只供複製，本站不會執行。比較 CLI 版本時可以直接開啟目標版本的安裝指令。設定異動擷取自公開發行重點，歷史建議可能已有後續變更，請搭配連結的官方文件查閱。
