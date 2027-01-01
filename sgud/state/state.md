# 狀態

- 下載 Facebook Reel 影片:`src/WDwloadReel.mjs`.規則帳本 §1 各條皆已做:`url` 收嚴(R-URL-01)、`opt.cookie` 由呼叫端提供且只送 `facebook.com` 網域(R-COOKIE-01、R-COOKIE-02)、轉址逐跳檢核(R-REDIRECT-01)、影片網址依序取第一個有效者且未使用欄位不解析(R-PARSE-01)、進度回呼不影響下載(R-PROG-01)、以 `opt.signal` 取消下載含事件被攔下者(R-ABORT-01)、檔首依品牌提前判定(R-MP4-01)、不再讀取之本體皆取消(R-BODY-01)、不寫死憑證(R-CRED-01)、`fp` 事前檢測含連結之實際路徑(R-FP-01)、相對 `fp` 於呼叫當下定案(R-FP-02)、原子寫入且連結以呼叫時為準(R-WRITE-01)、外來錯誤值遮蔽查詢參數值與 cookie(R-MASK-01)、公開文件與程式一致(R-DOC-01).
- 相依:`wsemi` `^1.9.135`(`isAbortSignal`、`fsChkFileTarget`、`fsWriteBufferAtomic`、`getDiagSecrets`、`maskDiagErr`、`getDiag`、`evEmit`、`htmlDecode`).
- 版本:`package.json` 1.0.99;晚於 1.0.99 之改動(R-FP-02、R-ABORT-01 之攔下、R-PARSE-01 之實體名稱、R-MP4-01 之複製量)尚在其後之版本.`dist` 與 `docs/` 由發布流程重建,發布後以 `node test/tools/credentialScan.mjs docs` 確認.
- 測試(16 檔,全部本機夾具、不連外):`test/WDwloadReel.test.mjs`(下載行為;另有需 `WDWLOAD_REEL_LIVE=1` 才跑之連外案)、`test/unit-fp-write.test.mjs`(`fp` 檢測、建夾、原子寫入、連結;一案真符號連結於無建立權限之 Windows 略過)、`test/unit-cwd.test.mjs`、`test/unit-abspath.test.mjs`、`test/unit-abort-intercept.test.mjs`、`test/unit-progress.test.mjs`、`test/unit-video-url.test.mjs`、`test/unit-mp4-head.test.mjs`、`test/unit-docs.test.mjs`、`test/unit-url-cookie.test.mjs`、`test/unit-unused-fields.test.mjs`、`test/unit-no-hardcoded-credential.test.mjs`、`test/api-release-body.test.mjs`、`test/api-redirect-cookie.test.mjs`、`test/api-mask-query.test.mjs`、`test/api-signal.test.mjs`(後四檔含本機伺服器或替身).
- 連外案(`WDWLOAD_REEL_LIVE=1`):現行版本未實跑(不得連外);對方下架影片、調整頁面或要求登入時會失敗,屬外部因素,須先確認再判定是否為本套件問題.驗下載檔為 mp4(檔首 box 型別 `ftyp`)且大於 1 MB,不比對確切位元組數.
- 已知限制見規則帳本 §3;要點:寫入失敗時清理盡力而為(暫存檔可能殘留)、新建之空上層資料夾不移除、`Content-Length` 不實時中段進度不準(末次為實際值)、品牌以清單處理、真符號連結與 FIFO／裝置檔未在本機實測、長度未滿 4 字元之查詢值不遮蔽、查詢值含 `@` 或 `;` 時 wsemi 多遮其片段(含片段恰為 `true` 等字者)、事件被攔下之中止於伺服器遲不回應時要等其回應.
- 待辦:`toolg/gDistRollup.mjs` 有一個既有之 eslint 錯誤(匯入 `getFiles` 未使用),屬發布腳本之標準寫法範圍.

## 最近一輪

### ip2096(2027-01-01)

- `fp` 定案、事件被攔下之中止、未知實體名稱、檔首只複製 256 位元組四項;全套 429 通過、0 失敗、2 略過;機械變異 58 項全殺.
