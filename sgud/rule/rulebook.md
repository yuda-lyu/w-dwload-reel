# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

定位:下載 Facebook Reel 影片為本機 mp4 之工具.唯一入口 `WDwloadReel(url, fp, opt)`(`src/WDwloadReel.mjs`).

## 1. 規則

### R-CRED-01 版控內容與建置產物不得寫死憑證

- 要求:`src/`、`dist/`、`toolg/`、`g.mjs`、`README.md`、`sgud/`、`test/` 不得寫死 cookie 或其他憑證.需要登入狀態者由呼叫端以 `opt.cookie` 提供.測試只用假值.
- 盤點指令:`node test/tools/credentialScan.mjs src dist toolg sgud g.mjs README.md`(有命中則離開碼 1;回報只含檔、行號、樣式名,不回顯內容);`docs/` 由發布流程重建,發布後另跑 `node test/tools/credentialScan.mjs docs`.
- 樣式(以鍵名之寫死寫法比對,不比對任何特定值):把含 `=` 之字面值指定給 cookie 標頭;字串字面值內兩組以上 Facebook cookie 鍵;單一鍵之真實值格式.`test/` 只套真實值格式(測試需要假值).
- 判準:命中 0.守門測試 `test/unit-no-hardcoded-credential.test.mjs`(含掃描器之盲點寫法自測).改掃描樣式時先過自測.

### R-URL-01 `url` 收嚴

- 要求:`url` 須為原始非空字串,可解析,協定 `https:`,主機為 `facebook.com` 或 `fb.watch` 或其子網域,不帶帳號密碼;不合即 reject `invalid url: must be a https url of facebook.com or fb.watch`,先於任何請求.請求使用解析後之正規化網址(檢查之值即使用之值).
- 單一擁有者:`toPageUrl`(同時檢核轉址目標,見 R-REDIRECT-01).
- 測試:`test/unit-url-cookie.test.mjs`〈url收嚴〉.

### R-COOKIE-01 `opt.cookie` 為安全相關鍵

- 要求:`undefined`／`null` 視為未給、不送任何 cookie;給了而不是「非空且只含可印出 ASCII(0x20~0x7E)之原始字串」者(含讀取即拋錯)reject `invalid opt.cookie: must be a non-empty string of printable ASCII characters`,先於任何請求,訊息不帶值.`opt` 給了而非一般物件者 reject `invalid opt: must be a readable object`.讀取經 wsemi `getOptReader` 之 `rd.strict`.其餘鍵(`funProg`)無效視為未給.
- 理由:換行等控制字元會使內建 `fetch` 拋出之錯誤訊息帶出標頭值,故須於入口擋下.
- 測試:`test/unit-url-cookie.test.mjs`〈opt.cookie〉.

### R-COOKIE-02 cookie 只送 Facebook 網域之頁面請求

- 要求:只有主機為 `facebook.com` 或其子網域之頁面請求附 cookie;`fb.watch`、影片下載請求、他網域一律不附.判定依瀏覽器之 cookie 網域語意(`facebook.com` 之 cookie 不送 `fb.watch`);`fb.watch` 轉到 `www.facebook.com` 之那一跳附之.
- 單一擁有者:`DOMAINS_COOKIE` 與 `fetchPage`.
- 請求站點全集:`git grep -n "fetch(" -- src`,共 2 處:①`fetchPage` 之頁面請求(依本規則附 cookie);②影片下載 `fetch(target)`(不帶任何標頭).
- 測試:`test/unit-url-cookie.test.mjs`〈cookie只送Facebook網域〉、`test/api-redirect-cookie.test.mjs`.

### R-REDIRECT-01 頁面請求自行逐跳跟隨轉址

- 要求:頁面請求用 `redirect: 'manual'`,對 301、302、303、307、308 自行跟隨,至多 20 次;每一跳之目標須通過 R-URL-01 之檢核,不合即 reject `redirect target is not a https url of facebook.com or fb.watch` 且不向其發請求;超過上限 reject `too many redirects`;3xx 而無 `Location` 以 HTTP 狀態失敗.每一跳依自身主機決定是否附 cookie.
- 測試:同 R-COOKIE-02.

### R-PARSE-01 只解析下載所需之欄位

- 要求:自頁面只取影片網址(`sd`、`hd`);標題、縮圖、長度等未使用之欄位不解析,其缺漏或格式不合不得使下載失敗.
- 測試:`test/unit-unused-fields.test.mjs`.

### R-TEST-01 測試不連外

- 要求:預設全套不得向外部網站(含 Facebook)發請求;用 `test/tools/fixtures.mjs` 之替身 `fetch` 或本機夾具伺服器,並以 `test/tools/netGuard.mjs` 拒絕非回送位址之連線.連外實跑(`test/WDwloadReel.test.mjs` 之 live 案)僅於環境變數 `WDWLOAD_REEL_LIVE=1` 時執行,需 cookie 者另設 `WDWLOAD_REEL_COOKIE`.

## 2. 改動範圍 → 測試

本套件無 e2e 測試;全部測試為 unit／api,數秒內完成,任何改動皆跑全套(`npm test`).改 `src/` 後須以 `node toolg/gDistRollup.mjs` 重建 `dist` 再跑(守門含 `dist`).

## 3. 已知限制

- 頁面只有 `hd` 網址而無 `sd` 時回 `no video url found in page`.
- `fp` 僅檢核為非空字串.
- 影片下載網址取自頁面內容,不另檢核網域(不帶 cookie).
- 需要登入之頁面,不給 `opt.cookie` 時可能取不到影片網址(取決於對方).

## 4. 破壞性變更紀錄

`1.0.74` 之後之版本:套件不再內建任何 cookie(改由 `opt.cookie` 提供);`url` 收嚴(R-URL-01);轉址逐跳檢核(R-REDIRECT-01);`opt` 須為一般物件;`url` 無效之訊息由 `invalid url` 改為 `invalid url: must be a https url of facebook.com or fb.watch`.詳見 README〈Breaking changes〉.
