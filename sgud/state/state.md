# 狀態

- 下載 Facebook Reel 影片:`src/WDwloadReel.mjs`.`url` 收嚴(R-URL-01)、`opt.cookie` 由呼叫端提供且只送 `facebook.com` 網域(R-COOKIE-01、R-COOKIE-02)、轉址逐跳檢核(R-REDIRECT-01)、未使用欄位不解析(R-PARSE-01)、不寫死憑證(R-CRED-01)、`fp` 事前檢測含落點種類與上層(R-FP-01)、原子寫入且建夾寫入之結果必檢查(R-WRITE-01)、外來錯誤值遮蔽查詢參數值與 cookie(R-MASK-01)皆已做,已重建 `dist`.
- 相依:`wsemi` `^1.9.116`(`fp` 事前檢測改用其 `fsChkFileTarget`、查詢值遮蔽改用 `getDiagSecrets` 之 `queryValues: 'all'`,自寫者已刪).
- 版本:`package.json` 為 `1.0.87`(已發布,含 2026-12-16 之 R-FP-01、R-WRITE-01、R-MASK-01 修正);2026-12-17 之改用 wsemi 者尚未發布.發布時流程重產 `docs/`,發布後以 `node test/tools/credentialScan.mjs docs` 確認.
- 測試(全部本機夾具、不連外):`test/WDwloadReel.test.mjs`(下載行為;另有需 `WDWLOAD_REEL_LIVE=1` 才跑之連外案)、`test/unit-fp-write.test.mjs`(`fp` 檢測、建夾、原子寫入、連結;一案真符號連結於無建立權限之 Windows 略過)、`test/unit-url-cookie.test.mjs`、`test/unit-unused-fields.test.mjs`、`test/unit-no-hardcoded-credential.test.mjs`、`test/api-redirect-cookie.test.mjs`、`test/api-mask-query.test.mjs`(本機伺服器與替身).最近一次全套:2026-12-17,181 通過、2 略過(連外案、真符號連結案).
- 配合 wsemi 1.9.128(2026-12-26,晚於 `1.0.93`):以該版之編譯複本代換後執行全部 7 檔,182 通過、2 略過;`test/unit-fp-write.test.mjs`〈下載期間fp變為資料夾〉之期望改為 `EISDIR`,並新增〈Windows上層資料夾之名稱為保留裝置名或以點、空白結尾〉1 案,兩案於較舊之 wsemi 為紅.`src` 只改註解.
- wsemi 1.9.128 發布版之 `fsChkFileTarget` 改為連上層各段一併判定(2026-12-27):上列新增案改為〈於請求前即拒,不發任何請求〉,README、JSDoc、帳本同改;原記於帳本之限制「整支影片已下載才失敗」消失.
- 連外案(`WDWLOAD_REEL_LIVE=1`):本次改版後未實跑(不得連外);對方下架影片、調整頁面或要求登入時會失敗,屬外部因素,須先確認再判定是否為本套件問題.驗下載檔為 mp4(檔首 box 型別 `ftyp`)且大於 1 MB,不比對確切位元組數.
- 已知限制見規則帳本 §3;要點:寫入失敗時清理盡力而為(暫存檔可能殘留)、新建之空上層資料夾不移除、`Content-Length` 不實時中段進度可能超過 100、真符號連結與 FIFO／裝置檔未在本機實測、長度未滿 4 字元之查詢值不遮蔽、查詢值含 `@` 或 `;` 時 wsemi 多遮其片段(含片段恰為 `true` 等字者).
- 待辦:`toolg/gDistRollup.mjs` 有一個既有之 eslint 錯誤(匯入 `getFiles` 未使用),屬發布腳本之標準寫法範圍.
