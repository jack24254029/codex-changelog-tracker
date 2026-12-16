# Codex 與 ChatGPT 更新日誌

[開啟繁中追蹤站](https://jack24254029.github.io/codex-changelog-tracker/) · [訂閱 RSS](https://jack24254029.github.io/codex-changelog-tracker/feed.xml)

按日期、產品與更新類型查閱繁體中文摘要，也可以搜尋 CLI 版本或關鍵字。共同公告在兩個產品篩選中都看得到，總數只算一次。展開卡片可檢視原文標題、官方連結、補充重點與分享網址。這是非官方整理，功能、方案與適用地區請以 OpenAI 公告為準。

## 資料來源與限制

- [OpenAI 合併日誌](https://learn.chatgpt.com/docs/changelog)的[公開 RSS](https://learn.chatgpt.com/docs/changelog/rss.xml)涵蓋 Codex 和部分 ChatGPT 公告，首批紀錄可回溯到 2025 年 5 月。
- 另收錄 [ChatGPT 版本紀錄](https://help.openai.com/en/articles/6825453-chatgpt-release-notes)自 2026 年 11 月起的公告。依日期及標題合併，異名的同一則公告可在 `scripts/sync.py` 的 `ALIASES` 加入對應。
- 首批 248 則已整理繁中標題和摘要，官方沒有列出內容的 CLI 版本只提供版本資訊與連結。新項目自動整理分類、版本與關鍵字並標示「摘要待補」。產品分類採規則判斷，可能需要人工調整。
- 每日同步只使用公開來源，不會呼叫付費翻譯服務或通知機器人。版面與程式自行製作，功能參考 [Claude Changelog Tracker](https://github.com/z0furu/claude-changelog-tracker)。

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

瀏覽器測試會尋找 google-chrome，也可透過 `CHROME` 指定執行檔路徑。測試使用暫存目錄與獨立瀏覽器設定檔。離線驗證期間會在本機回送位址提供暫時的網站，測試會關閉連線再重新開啟日誌。

## 補寫摘要

1. 在資料 PR 的分支或由最新 `main` 建立的功能分支補寫摘要。若要手動抓取新公告，可執行 `python3 scripts/sync.py --refresh`。
2. 編輯 `assets/updates.js` 中標記為 `"pending": true` 的項目。核對原文後調整 `products`、`topic`、`title`、`summary`、`points`，最後將 `pending` 設為 `false`。保留原始識別碼、日期、版本與英文標題。
3. 重新建置並執行測試，將資料檔和 `feed.xml` 的變更一起送 PR。後續同步會沿用已整理的摘要。

## 發布

- GitHub Pages 的來源選擇 GitHub Actions。PR 目標為 `main` 時執行離線驗證，包含 320px、390px、1440px 的 Chrome 操作測試。
- 合併至 `main` 後檢查來源、測試並發布已核准的紀錄。每日排程為台灣時間 08:17，實際啟動時間依 GitHub 排程而定。亦可從 Actions 選擇 `main` 手動執行。
- 排程或手動執行時分別比對兩個官方來源與第三方重置追蹤資料，僅在內容有變時建立或更新 `automation/changelog-*` 資料 PR。相同內容、已有人工修改或目標分支已前進時，不覆寫待審分支。維護者可在現有 PR 補寫摘要或另開後續 PR。
- `python3 scripts/sync.py --review --build` 可在本機比對來源。待審資料只放在 `.cache/proposal/`，實際發布的 `dist/` 只包含主分支資料和本次檢查狀態。排程不會核准或合併 PR。維護者合併後才會更新公開文章與 RSS。
- 儲存庫需開啟 Actions 建立及核准 PR 的合併權限選項。預設權限仍為唯讀，只有提出資料 PR 的工作具有內容與 PR 寫入權限。GitHub 可能要求維護者在機器人 PR 按下 **Approve workflows to run** 才執行 CI，詳見 [GitHub 觸發工作流程說明](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)。
- 官方日誌載入失敗或網站驗證失敗時不會部署。第三方重置服務無法使用時沿用核准快照。可在 Actions 查看失敗步驟，修正解析規則後重跑。若需復原，從可用的版本建立修復 PR。

## 閱讀與比較

- 第一次開啟以當下的清單為基準，之後新增的識別碼才會標成未讀。一般清單展開單則更新會標為已讀。在未讀清單中請手動標記，避免正在閱讀的卡片消失。閱讀狀態與收藏只存在該瀏覽器，不會跨裝置同步。
- 重大更新、標籤和週報分類依標題與摘要的關鍵字整理。可交叉使用產品、重大更新、未讀、收藏與主題標籤。週報按週一至週日分組，預設顯示台灣本週，可另挑產品與有公告的歷史週次。
- CLI 版本比較使用數字版本號，列出高於目前版本且不超過目標版本的已收錄項目，另附官方 GitHub 差異連結。

## 開發指南與分享

「篩選」中的「複製篩選網址」會把產品、日期、類型、標籤、排序、重大更新和搜尋文字放在網址片段。分享前請確認關鍵字適合公開，收藏和未讀狀態不會附上。

「開發指南」提供依本站所收錄版本產生的 npm 安裝指令、CLI 設定異動、模型公告沿革與範例。指令只供複製，本站不會執行。比較 CLI 版本時可以直接開啟目標版本的安裝指令。設定異動擷取自公開發行重點，歷史建議可能已有後續變更，請搭配連結的官方文件查閱。

## 同步狀態、訂閱與離線閱讀

- 點選頁首「最後檢查」查看台灣時間的來源檢查、資料版本、待審異動與待補摘要數。超過 36 小時未成功檢查會顯示「檢查逾時」。用「篩選」裡的「只看待補摘要」即可列出已公開但仍缺摘要的文章。
- 可訂閱 [全部](https://jack24254029.github.io/codex-changelog-tracker/feed.xml)、[Codex](https://jack24254029.github.io/codex-changelog-tracker/feed-codex.xml)、[ChatGPT](https://jack24254029.github.io/codex-changelog-tracker/feed-chatgpt.xml)、[CLI](https://jack24254029.github.io/codex-changelog-tracker/feed-cli.xml) 或 [重大更新](https://jack24254029.github.io/codex-changelog-tracker/feed-important.xml)。各清單提供最近 50 則符合條件的文章。
- 首次連線載入並完成快取後，可離線閱讀公開日誌。支援的瀏覽器可透過頁尾按鈕或瀏覽器選單安裝到裝置。看到「有新版日誌」時按一下重新整理。外部文件、原始公告和線上 RSS 仍需要網路。

## 來源修訂與資料檢查（v1.4）

自 v1.4 起，為已收錄公告建立文字比對基準。兩個來源分別計算章節指紋，忽略排版與 CLI 貢獻者清單。相同識別碼的標題、日期或內文變更會進入資料 PR，請人工核對原文與保留的繁中摘要。合併後展開「已修訂」卡片可看初次發布日期、偵測時間與變動欄位。無法回溯基準以前的修訂，說明中心更名若連帶改變識別碼，需要人工確認合併。

檢查重複識別碼、版本、同日標題、缺漏欄位、日期、常見簡體及用語。新摘要可標示待補。部署後自動比對核准資料、前端、五份 RSS，並在 Chrome 操作正式站的搜尋與篩選。

同步時以官方 RSS 目前最早的 CLI 公告日期為檢查起點。更早且已移出 RSS 的版本與繁中摘要仍保留在本站。若來源大量縮減、找不到任何 CLI 公告，或檢查範圍內的已知版本消失，就會停止部署。官方版本跳號不影響同步。

## 追蹤中心（v1.5）

- 選取產品、平台、類型及主題。同一組只要符合其中一項，不同組須同時符合。按「只看追蹤」可套用選擇，首頁的篩選標籤可以取消限制。
- 在首頁調好篩選，再到「追蹤中心 → 常用篩選」命名及儲存。可指定下次首頁顯示的清單，直接開啟文章或公開篩選連結時以網址為準。
- 單篇閱讀會加入最近紀錄，全部展開不會。可下載篩選結果的 Markdown，或在「備份匯出」手動轉移收藏與閱讀紀錄。匯入 JSON 會合併、去重及略過未知項目，保留未讀狀態。
- 偏好與紀錄只保存在目前的瀏覽器。備份檔含文章識別碼，請自行保管。分享連結排除追蹤設定、常用篩選名稱與個人紀錄，但會包含輸入的搜尋文字。

## CLI 升級分析（v1.6）

在「CLI 版本比較」選擇目前與目標版本。升級檢查表列出已整理的棄用、移除、設定移轉及相容性提醒。展開下方各區可查看官方新功能與問題修正章節、按異動類型篩選設定與實驗功能沿革，以及查看發行重點提及 Windows、WSL、macOS 和 Linux 的版本。可下載含版本與原文連結的 Markdown 報告。

平台依公開發行重點的字詞辨識。相容性及狀態轉換由人工按版本整理，可能晚於最新公告，未列出提醒也可能受影響。若公告僅寫預設啟用，不推定已正式推出。升級前請檢查官方完整差異。

## [統計分析](https://jack24254029.github.io/codex-changelog-tracker/#statistics)（v1.7）

- 在年度總覽切換年份或產品。年度熱圖可左右捲動，點選日期或月份即可回到對應公告。開啟統計會沿用首頁產品，其餘篩選獨立。共同公告在兩個產品各列一次，合計只算一次。
- CLI 間隔依年度內相鄰發布日計算，包含同日發布，至少兩版才顯示。提供平均、中位數與最短、最長間隔。
- 類型占比依每則公告的主要類型計算，標籤可重複出現在不同公告。模型時間軸依公告日列出發布、變更及退役消息，另附官方來源。
- 所有數字只反映本站收錄範圍。兩個來源的涵蓋期間不同，零筆代表本站未收錄該期間的公告。

## [Codex 額度重置](https://jack24254029.github.io/codex-changelog-tracker/#resets)（v1.8）

首頁的「全部」與「Codex」會顯示最近已審核的一般重置及預存重置。點「查看紀錄」可切換台灣時間或 UTC，依年度、類型和來源篩選，再點熱圖日期查看當日公告。用「複製專區連結」可分享入口。

- **一般重置**會自動套用至符合資格的帳號。**預存重置**要在期限內兌換。個人週期刷新與付費即時重置不列入統計。請在 Codex 用量頁面確認實際額度及期限，詳見 [OpenAI 重置說明](https://help.openai.com/en/articles/20001498-how-resets-work-in-codex)。
- 資料來自第三方 [Codex Resets](https://codex-resets.com/zh-TW) 的[公開 API](https://codex-resets.com/api/docs)。貼文與觀測資料分開標示，預設只列有原始貼文的紀錄。每則按主要類型計一次，分類與來源不同時會標註。間隔按同類公告時間差計算，無法預測個人用量何時恢復。
- 每日排程或手動執行時，`scripts/resets.py` 讀取狀態與分頁歷史，排除 AI 預測。預告尚未列入歷史前不計入統計。GitHub Actions 只從已核准的 `assets/reset-data.js` 建站，保留人工審核。第三方異動不會改變原有日誌筆數或五份 RSS。網頁不會直接向第三方 API 查詢。
- 維護者請在資料 PR 核對來源、重複事件及兌換方式。保留原始 `id`、`reset_type`、`announced_at`、`source` 與 `fingerprint`，補上繁中 `summary`、適用的 `scope` 與期限 `expiry`。必要時用 `category` 校訂主要類型，同時加發預存重置時可標記 `includesBanked`。修改來源後須重新確認舊摘要。
- 公開快照與成功核對時間分開顯示。若服務中斷、分頁缺漏或來源格式異常，保留最後核准的快照並顯示提醒。超過 36 小時未核對會標示可能過期。每日排程與資料審核可能造成延遲。
