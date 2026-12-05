# 狀態

- 下載 Facebook Reel 影片:`src/WDwloadReel.mjs`.`url` 收嚴(R-URL-01)、`opt.cookie` 由呼叫端提供且只送 `facebook.com` 網域(R-COOKIE-01、R-COOKIE-02)、轉址逐跳檢核(R-REDIRECT-01)、未使用欄位不解析(R-PARSE-01)、不寫死憑證(R-CRED-01)皆已做,已重建 `dist`.
- 尚未發布(`package.json` 版本仍為 `1.0.74`);發布時流程重產 `docs/`,發布後以 `node test/tools/credentialScan.mjs docs` 確認.
- 測試(全部本機夾具、不連外):`test/WDwloadReel.test.mjs`(下載行為;另有需 `WDWLOAD_REEL_LIVE=1` 才跑之連外案)、`test/unit-url-cookie.test.mjs`、`test/unit-unused-fields.test.mjs`、`test/unit-no-hardcoded-credential.test.mjs`、`test/api-redirect-cookie.test.mjs`(本機伺服器).最近一次全套:2026-12-05,110 通過、1 略過(連外案).
- 連外案(`WDWLOAD_REEL_LIVE=1`):本次改版後未實跑(不得連外);對方下架影片、調整頁面或要求登入時會失敗,屬外部因素,須先確認再判定是否為本套件問題.驗下載檔為 mp4(檔首 box 型別 `ftyp`)且大於 1 MB,不比對確切位元組數.
- 已知限制見規則帳本 §3.
