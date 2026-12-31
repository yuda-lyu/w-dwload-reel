# 狀態

- 下載 Facebook Reel 影片:`src/WDwloadReel.mjs`.規則帳本 §1 各條皆已做:`url` 收嚴(R-URL-01)、`opt.cookie` 由呼叫端提供且只送 `facebook.com` 網域(R-COOKIE-01、R-COOKIE-02)、轉址逐跳檢核(R-REDIRECT-01)、影片網址依序取第一個有效者且未使用欄位不解析(R-PARSE-01)、進度回呼不影響下載(R-PROG-01)、以 `opt.signal` 取消下載(R-ABORT-01)、檔首依品牌提前判定(R-MP4-01)、不再讀取之本體皆取消(R-BODY-01)、不寫死憑證(R-CRED-01)、`fp` 事前檢測含連結之實際路徑(R-FP-01)、原子寫入且連結以呼叫時為準(R-WRITE-01)、外來錯誤值遮蔽查詢參數值與 cookie(R-MASK-01)、公開文件與程式一致(R-DOC-01).
- 相依:`wsemi` `^1.9.132`(`isAbortSignal`、`fsChkFileTarget`、`fsWriteBufferAtomic`、`getDiagSecrets`、`maskDiagErr`、`getDiag`、`evEmit`、`htmlDecode`).
- 版本:re1800 之修正已隨 `1.0.97`、`opt.signal` 已隨 `1.0.98` 發布;本輪(rl1983)之修正晚於 `1.0.98`.`dist` 與 `docs/` 由發布流程重建,發布後以 `node test/tools/credentialScan.mjs docs` 確認.
- 測試(13 檔,全部本機夾具、不連外):`test/WDwloadReel.test.mjs`(下載行為;另有需 `WDWLOAD_REEL_LIVE=1` 才跑之連外案)、`test/unit-fp-write.test.mjs`(`fp` 檢測、建夾、原子寫入、連結;一案真符號連結於無建立權限之 Windows 略過)、`test/unit-progress.test.mjs`、`test/unit-video-url.test.mjs`、`test/unit-mp4-head.test.mjs`、`test/unit-docs.test.mjs`、`test/unit-url-cookie.test.mjs`、`test/unit-unused-fields.test.mjs`、`test/unit-no-hardcoded-credential.test.mjs`、`test/api-release-body.test.mjs`、`test/api-redirect-cookie.test.mjs`、`test/api-mask-query.test.mjs`、`test/api-signal.test.mjs`(後四檔含本機伺服器或替身).
- 連外案(`WDWLOAD_REEL_LIVE=1`):現行版本未實跑(不得連外);對方下架影片、調整頁面或要求登入時會失敗,屬外部因素,須先確認再判定是否為本套件問題.驗下載檔為 mp4(檔首 box 型別 `ftyp`)且大於 1 MB,不比對確切位元組數.
- 已知限制見規則帳本 §3;要點:寫入失敗時清理盡力而為(暫存檔可能殘留)、新建之空上層資料夾不移除、`Content-Length` 不實時中段進度不準(末次為實際值)、品牌以清單處理、真符號連結與 FIFO／裝置檔未在本機實測、長度未滿 4 字元之查詢值不遮蔽、查詢值含 `@` 或 `;` 時 wsemi 多遮其片段(含片段恰為 `true` 等字者).
- 待辦:`toolg/gDistRollup.mjs` 有一個既有之 eslint 錯誤(匯入 `getFiles` 未使用),屬發布腳本之標準寫法範圍.

## 本輪(rl1983,2026-12-31)

外審 3 條已修正:`"src"` 欄取整個值、解碼後才判是否為網址(R-PARSE-01);印出之 `funProg` 失敗不遮長度未滿 4 字元之值(R-MASK-01);README〈Breaking changes〉改寫為以 `opt.signal` 取消.

- 全套:400 通過、0 失敗、2 略過(連外案、真符號連結案).
- 新測試對改前之 `src` 有 7 案轉紅,逐項改回 4 處皆轉紅;改動行之機械變異 20 項全數被殺(其中 12 項為測試懸置,縮短案時限重跑後轉紅).
- 改前改後以 6000 個隨機頁面比對:結果不同者其 `"src"` 皆為跳脫寫法、解碼後不是 http(s) 網址、查詢字串內另含網址,或前一個 `"src"` 之跳脫不合法而改取其後者.
