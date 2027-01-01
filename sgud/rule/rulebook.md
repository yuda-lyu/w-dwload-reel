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

- 要求:頁面請求用 `redirect: 'manual'`,對 301、302、303、307、308 自行跟隨,至多 20 次;每一跳之目標須通過 R-URL-01 之檢核,不合即 reject `redirect target is not a https url of facebook.com or fb.watch` 且不向其發請求;超過上限 reject `too many redirects`;3xx 而無 `Location` 以 HTTP 狀態失敗.每一跳依自身主機決定是否附 cookie.各跳回應之本體依 R-BODY-01 取消,取消失敗仍續跟隨.
- 測試:同 R-COOKIE-02.

### R-PARSE-01 只解析下載所需之欄位

- 要求:自頁面只取影片網址(`sd`、`hd`);標題、縮圖、長度等未使用之欄位不解析,其缺漏或格式不合不得使下載失敗.
- 影片網址之選法:`PATTERNS_HD`(3 種樣式)依序取第一個有效者,全部無效才依序試 `PATTERNS_SD`(4 種);有效＝解碼後可解析為 `http:` 或 `https:` 之網址.空字串、相對網址、解不開者視為該樣式無效而續試下一個,不得使整體失敗;皆無則 reject `no video url found in page`,不發影片請求.各樣式之擷取範圍為整個欄位值,是否為網址一律於解碼後才判,樣式內不得以 `https://` 等字樣篩選(否則 `blob:https://…` 被當成有效、`https:\/\/…` 反而抓不到、查詢字串內含另一網址者只取到後半).
- 看第幾個命中:各樣式只看頁面內第一個命中(其後者可能屬頁面內之其他影片);例外為 `PATTERNS_SD` 末項之 `"src"`(帶 `g`),此為指令碼、圖片亦用之通用欄位名,依序取第一個有效者.
- 解碼次序:①整頁之 HTML 實體(`decodeEntities`:只解以分號結尾者,具名與數值皆解,只解一層;wsemi `htmlDecode` 對未知之名稱若開頭恰為舊式名稱(`&notarealentity;`、`&copyx;`、`&ampx;`)會只解開頭,本套件以「解出之值以分號結尾而非正是 `;`」認出並原樣保留,`&semi;` 與數值參照照常);②字串跳脫(`unescapeJs`:`\uXXXX`、`\u{…}`、`\xXX`、單字元跳脫;不合法者整個值無效);③去除 tab 與換行(URL 標準).各步只做一次,不重掃已解出之內容.
- 單一擁有者:`findVideoUrl`(呼叫點 2,HD 與 SD 各一).
- 測試:`test/unit-unused-fields.test.mjs`、`test/unit-video-url.test.mjs`.

### R-PROG-01 進度回呼只供觀察

- 要求:`opt.funProg` 拋出任何值、或回傳之 Promise 被拒,皆不影響下載與其後之回報,不得成為未處理之拒絕;檔案已就位者一律 resolve `'ok'`.每次下載只以 `console.log` 印出第 1 次失敗(固定訊息 `MSG_PROG`,附經 R-MASK-01 遮蔽之原錯誤),其後照常呼叫.呼叫時不帶接收者.
- 數值:中段為 `min(已下載量/總量 × 99, 99)`,整數部分變動才回報;末次固定為 `(100, 實際位元組數, 實際位元組數)` 且只在寫入成功之後.總量取自 `Content-Length`,只收純十進位數字且為安全整數者,其餘視為未知(只有末次).
- 單一擁有者:`emitProg`(wsemi `evEmit`,錯誤交 `funError`).站點全集:`git grep -n -E "emitProg\(|funProg\(" -- src` 之程式碼共 3 處:呼叫端函數之唯一呼叫(`ev.on` 內)、中段回報、末次回報.
- 測試:`test/unit-progress.test.mjs`.

### R-ABORT-01 取消下載

- 要求:`opt.signal`(`AbortSignal`)於寫檔之前中止即取消:停止請求並釋放連線、不再回報、不寫檔、既有之檔不變,reject 值恰為 `signal.reason`(不包裝、不遮蔽).呼叫時已中止者不發任何請求、不建資料夾;寫檔之後才中止者不影響結果.給了而非 `AbortSignal`(含讀取即拋錯)reject `invalid opt.signal: must be an AbortSignal`,先於任何請求;`undefined`、`null` 視為未給.介面同 w-dwload-file 之同名選項.
- 事件被攔下:使用端 `signal` 上較早之監聽以 `stopImmediatePropagation` 攔下 `abort` 者,本套件之監聽不會被呼叫;另以 `syncAbort`(查 `signal.aborted` 而中止 `ac`)於每次外來操作結束(收到資料或失敗)時查看,之後 `signal.throwIfAborted()`.故至遲於寫檔前生效;寫檔前最後一次操作為讀到結束,其後至寫檔之間沒有等待亦不呼叫使用端函數.`signal` 之讀取時點僅加上「每次收到資料後、寫檔前」.
- 作法:`WDwloadReel` 另建本次之中止器 `ac` 交給 `dwloadReel`,落定即移除 `signal` 上之監聽.不把 `signal` 直接交給 `fetch`:請求結束後仍會在其上留監聽.失敗值換成 `signal.reason` 只在 `WDwloadReel` 一處.
- 站點全集:`git grep -n -E "signal|syncAbort|external\(" -- src`:請求 2 處(頁面、影片)皆帶 `signal`;外來操作一律經 `external`(4 處:頁面請求、`res.text()`、影片請求、`reader.read()`),`external` 內 `syncAbort()` 2 處(成功與失敗)、`throwIfAborted` 1 處.新增請求或等待時須經 `external` 或一併帶入.
- 測試:`test/api-signal.test.mjs`、`test/unit-abort-intercept.test.mjs`(事件被攔下之各時點).

### R-MP4-01 檔首判定

- 要求:收到前 `HEAD_LEN`(256)位元組即判定(不足者收完才判),判定只複製所需之前 256 位元組(`Buffer.concat(chunks, Math.min(received, HEAD_LEN))`),不合者停止下載、不寫檔,reject `downloaded but not valid mp4 (first 16 bytes: …)`.第 5 至 8 位元組須逐位元組等於 `ftyp`(以 `latin1` 比對,不得用會丟最高位元之 `ascii`),且主品牌完整(至少 12 位元組).
- 品牌:主品牌屬 `BRANDS_OTHER`(圖片與圖片序列、JPEG 2000 系、純音訊)者拒,不看相容品牌;主品牌屬 `BRANDS_VIDEO` 者收;主品牌不明者,相容品牌含影片類即收,只含非影片類即拒,兩者皆無(全部不明)則收.相容品牌只讀至該 box 之長度為止,次版本之 4 位元組不是品牌.
- 理由:把真的影片判為無效會使下載無法使用,故不明者收;新增品牌時依此方向判斷,影片類漏列不致拒收,非影片類漏列則會放行.
- 成功而沒有本體之回應(204、205)reject `video response has no body`,不得成為原生錯誤.
- 站點全集:`git grep -n -E "isMp4Head\(|ascii|latin1" -- src`:判定 1 處,取字 1 處.
- 測試:`test/unit-mp4-head.test.mjs`.

### R-BODY-01 不再讀取之回應本體須取消

- 要求:凡不讀完之回應(頁面與影片之非 2xx、每一次轉址、無 `Location` 之 3xx、檔首不合、串流中途失敗)皆取消其本體或 reader,以釋放連線;取消不等待,其拒絕須接住且不改變結果.沒有本體者略過.
- 單一擁有者:`release`.站點全集:`git grep -n -E "release\(|cancel\(" -- src`:`release` 之呼叫 4 處(轉址、頁面非 2xx、影片非 2xx、影片串流之失敗),`cancel(` 只在 `release` 內 1 處.新增 `fetch` 站點或提早返回之路徑時,須同時補上.
- 測試:`test/api-release-body.test.mjs`(替身驗各站點各 1 次;本機伺服器驗連線確已關閉).

### R-DOC-01 公開文件與程式一致

- 要求:README 用法表列出全部 `fp` 拒收訊息且無不存在者;README、`g.mjs`、JSDoc 之範例只用已宣告之選項,所示進度數值合於 R-PROG-01 之公式;遮蔽之例外(`true`、`false`、`null`)只寫查詢參數值.
- 測試:`test/unit-docs.test.mjs`(訊息清單以實際呼叫取得,不手抄).改訊息、選項或進度公式時同時改文件.

### R-TEST-01 測試不連外

- 要求:預設全套不得向外部網站(含 Facebook)發請求;用 `test/tools/fixtures.mjs` 之替身 `fetch` 或本機夾具伺服器,並以 `test/tools/netGuard.mjs` 拒絕非回送位址之連線.連外實跑(`test/WDwloadReel.test.mjs` 之 live 案)僅於環境變數 `WDWLOAD_REEL_LIVE=1` 時執行,需 cookie 者另設 `WDWLOAD_REEL_COOKIE`.

### R-FP-01 `fp` 事前檢測

- 要求:下列不合者先於任何網路請求(頁面與影片)reject,訊息為固定詞彙、不帶輸入值.判定全歸 wsemi `fsChkFileTarget(fp)`(本套件不另寫):
  1. 字面形狀:同 `chkPath(fp, 'fp', { nonBlank: true, file: true })`(非空字串、不含 NUL、非純空白、為可寫入之檔案路徑:不以分隔字元結尾、最末段不為 `.`／`..`、非根、最末段為 Windows 嚴格規則下之單一檔名,各平台一致).
  2. 最末段檔名超過 255(Windows 以 UTF-16 碼元計,其他平台以 UTF-8 位元組計):`invalid fp: file name too long`(本判定先於下列者).
  3. 既存之項目(跟連結判定)須為一般檔:資料夾、指向資料夾之連結、懸空之連結、連結循環、具名管道(FIFO)、裝置檔、socket 皆 `invalid fp: must be a file or not exist`;取不到狀態者(`ENOENT`、`ENOTDIR` 以外之錯誤:權限不足、被系統占用、整段路徑超過系統上限等)同.
  4. 不存在者,其最近之既存上層須為資料夾(跟連結;懸空之連結、連結循環、取不到狀態者亦拒;逐層上查至根仍無一存在者亦拒):`invalid fp: must be under a folder`.
- 只能於寫入時得知者(不事前檢測):上層各段之名稱非法或過長(Windows 之 stat 回 `ENOENT`)、父資料夾無寫入權限、唯讀(Windows)或被占用(取得到狀態者)之目標、磁碟滿、下載期間路徑之種類改變.
- 呼叫時 `fp` 為指向既存檔之連結者,該檔之實際路徑須再通過同一檢測,不合者以同一套訊息於請求前拒絕;取不到實際路徑者 `invalid fp: must be a file or not exist`.
- 單一擁有者:判定為 wsemi `fsChkFileTarget`,呼叫點 2,皆在 `getWriteTarget`(`fp` 本身與連結之實際路徑);`getWriteTarget` 只於 `WDwloadReel` 開頭(`url` 檢測之後)呼叫 1 次,同時決定寫入之路徑(R-WRITE-01).
- 測試:`test/unit-fp-write.test.mjs`〈fp事前檢測〉、〈fp為指向檔案之連結〉.
- 變更紀錄:2026-12-17 由自寫之 `chkFpPlace` 改用 wsemi `fsChkFileTarget`(wsemi 1.9.116);新增拒收過長檔名與取不到狀態者,無放寬(149 個情境對拍).

### R-FP-02 `fp` 於呼叫當下定案

- 要求:相對之 `fp` 依呼叫當下之工作目錄,下載期間切換工作目錄不影響寫到哪裡;回傳值與錯誤訊息不變(仍用使用端所給之字串).
- 作法:`getWriteTarget` 檢測之後、任何等待之前以 `toAbsPath` 轉為絕對路徑,其後寫入只用該值.先檢測再轉(`path.resolve('')` 即工作目錄,且會消去尾端分隔字元).posix 上只接工作目錄、不以字面化簡 `..`;Windows 上完整路徑與以分隔字元結尾者原樣,其餘 `path.resolve`(與系統之字面解析同).連結者之寫入目標另經 `realpath`(R-FP-01),本即絕對.
- 同型之站點:`g.mjs` 為範例;本套件之公開函數只有 `WDwloadReel`,路徑參數只有 `fp`.
- 盤點:`git grep -n -E "toAbsPath\(|getWriteTarget\(|process\.cwd" -- src`(判準:`toAbsPath(` 定義 1 處、使用 1 處,位於 `getWriteTarget` 呼叫之後、第一個 `await` 之前).
- 測試:`test/unit-cwd.test.mjs`(子行程於呼叫後立即切換工作目錄)、`test/unit-abspath.test.mjs`(`toAbsPath` 之轉換).

### R-MASK-01 外來錯誤值不得帶出請求網址之查詢參數值與 cookie

- 要求:本次呼叫請求過之網址(各跳頁面網址、影片網址)之全部查詢參數值(原字面與解析後字面;無 `=` 者整段即值;`+` 另取空白形;值為 `true`／`false`／`null` 不列)與 `opt.cookie`(整串與各組值)列為秘密,經 wsemi `getDiagSecrets({ urls, values }, { queryValues: 'all' })` → `maskDiagErr` 遮蔽.依 wsemi 之對外錯誤清單規則,長度未滿 4 字元者不取代.
- 取值由 wsemi 做;本套件只把各網址之查詢字串改掛虛擬主機(`toQueryUrls`:原字面與解析後各一條),因直接給原網址時整串網址亦被列為秘密.改掛法之不變量:新舊清單比對「改前之清單 ⊆ 現行清單」.wsemi 1.9.135 起有 `keepHttpHost: true`(給原網址而主機不列秘密);以含帳密、片段內查詢、編碼值之網址比對,改用後少列者只有改掛所產生之虛擬主機字串(`query.invalid`),無真實秘密,惟依「清單不得少任何一項」之判準保留自寫.
- 只遮外來值,固定詞彙之 reject 不經遮罩;無可遮且不持有共用連線資源者原物件原樣(身分不變),有可遮者或持有 `http.Agent`、socket、http2 Session、undici 分派器者(wsemi 1.9.116 起,該資源呈 `'[Object]'`)為同類別之副本.
- `true`／`false`／`null` 之例外只屬查詢參數值;cookie 之值沒有例外(如 `a=true` 之 `true` 亦遮).
- 外來值出口全集(盤點指令:`git grep -n -E "external\(|maskOut\(|secrets:" -- src`):①頁面請求 `fetch`;②頁面回應之 `res.text()`;③影片請求 `fetch`(訊息併入 `fetch mp4 fail: …`);④影片串流之 `reader.read()`;⑤⑥頁面與影片之 `HTTP <status> <statusText>` 之 `statusText`(狀態碼為本套件自填,不遮);⑦印出之 `funProg` 失敗(`getDiag` 之 `secrets`,R-PROG-01),只給 `reject` 清單:`getDiag` 對細節預設用 `detail` 清單,該清單收 1 至 3 字元之值,訊息內之一般文字會被取代.不遮者:固定詞彙、`downloaded but not valid mp4 (first 16 bytes: …)`(回應本體前 16 位元組之十六進位,非網址)、寫入失敗(固定訊息 `write mp4 fail`).取消本體之失敗不交出(R-BODY-01),不是出口.
- 測試:`test/api-mask-query.test.mjs`;出口⑦為 `test/unit-progress.test.mjs`(遮蔽與長度下限各一案).
- 變更紀錄:2026-12-17 由自寫之 `queryValuesOf`(抽查詢值後以 `values` 傳入)改用 `queryValues: 'all'`;查詢值含 `@`、`;` 時 wsemi 另列其片段(多遮),4029 個網址之清單比對無少列.

### R-WRITE-01 寫檔為原子寫入,結果必檢查

- 要求:影片以 wsemi `fsWriteBufferAtomic` 寫入(同資料夾暫存檔再改名就位),上層資料夾不存在由其建立(遞迴 `mkdir`,指向資料夾之 junction／連結照常寫入);結果以 `chkFsResult(r, 'write mp4 fail')` 檢查,失敗即 reject `Error('write mp4 fail')`(系統錯誤碼在 `err.code`).失敗時不得留下半檔或暫存檔,既有之檔內容不得改變,且不回報 `funProg` 100.
- 連結以呼叫時之判定為準:呼叫時 `fp` 為指向既存檔之連結者寫至當時所指之檔(原子寫入本身不經連結寫入,故由 `getWriteTarget` 於入口解析一次),其後連結改指他處亦不跟進;呼叫時不是連結而下載期間變成連結者,由原子寫入拒收(`EINVAL`),所指之檔不變.寫入前不得再解析一次.懸空之連結於事前檢測拒收(R-FP-01),不於所指處建立項目.
- 寫入步驟之失敗之 `err.code`:系統錯誤碼;下載期間路徑變為資料夾者 `EISDIR`、變為連結或其他非一般檔者 `EINVAL`(wsemi 1.9.128 起,原為 `undefined`).Windows 上層資料夾之名稱為保留裝置名或以點、空白結尾者不到此步:wsemi 1.9.128 起由請求前之檢測拒絕(R-FP-01),原照寫.
- 站點全集:`git grep -n -E "writeFile|fsWrite|mkdir|fsCreateFolder" -- src`,寫檔僅 1 處(`fsWriteBufferAtomic`).
- 測試:`test/unit-fp-write.test.mjs`〈建夾與寫入〉、〈fp為指向檔案之連結〉.

## 2. 改動範圍 → 測試

本套件無 e2e 測試;全部測試為 unit／api,數秒內完成,任何改動皆跑全套(`npm test`).改 `src/` 後須以 `node toolg/gDistRollup.mjs` 重建 `dist` 再跑(守門含 `dist`).

## 3. 已知限制

- 同一樣式於頁面內出現多次時只看第一個;第一個無效而其後有效者不採用(`"src"` 除外,R-PARSE-01).
- `"src"` 取到之第一個 http(s) 網址可能是指令碼或圖片:頁面沒有其他可用欄位時,該網址會被請求,並以檔首判定拒絕(`downloaded but not valid mp4 …`),而非 `no video url found in page`.
- 品牌以清單處理(R-MP4-01):清單外之圖片或音訊品牌會被當成不明而收下.
- `fp` 之檔名規則各平台一律套 Windows 嚴格規則:POSIX 上含 `<>:"|?*`、尾端點或空白、或為保留裝置名之檔名被拒收;連結所指之檔之實際路徑亦同.
- 原子寫入以新檔取代舊檔:既有檔之權限與 ACL 不保留、硬連結之其他名稱仍為舊內容;POSIX 上唯讀之既有檔亦被取代(Windows 上唯讀檔仍寫入失敗);裝置檔與具名管道不收(事前檢測即拒,R-FP-01).
- `fp` 指向之暫時狀態於事前檢測與寫入之間可能改變(檢測後才變成資料夾等),由寫入步驟以 `write mp4 fail` 回報.
- 寫入失敗之清理為盡力而為:清除暫存檔失敗或行程中途被終止時,目標資料夾可能殘留 `*.tmp`(目標檔本身仍是原內容或完整新內容);套件不回報殘留清單.
- 上層資料夾不存在時先建立再寫入;其後寫入失敗者,新建之空資料夾不移除.
- `Content-Length` 與實際位元組數不符時,中段之 `na` 為標頭之值:小於實際者提早到 99 而不再回報,大於實際者中段到不了 99;末次一律為實際位元組數.
- 真實之檔案符號連結行為(寫經連結、保留連結)未於本機驗證(Windows 無建立權限),僅以替身驗路由;FIFO、裝置檔、socket 之拒收亦只以替身驗(本機無 POSIX 環境).
- 查詢參數值與 cookie 之遮蔽只取代長度 4 字元以上者(wsemi 對外錯誤清單之規則);無 `=` 之查詢段整段視為值;無法由本套件辨識之變形(如伺服器截段或另行編碼後回顯)不遮.
- 查詢值含 `@` 或 `;` 者,wsemi 另把片段列為秘密(可能連參數名、網域一併遮);片段恰為 `true`／`false`／`null`(如 `?x=ab;true`、`?m=a@x/true`)時該字亦被取代.屬 wsemi `getDiagSecrets` 之行為,本套件不另行過濾.
- 影片下載網址取自頁面內容,不另檢核網域(不帶 cookie).
- 需要登入之頁面,不給 `opt.cookie` 時可能取不到影片網址(取決於對方).

## 4. 破壞性變更紀錄

`1.0.74` 之後之版本:套件不再內建任何 cookie(改由 `opt.cookie` 提供);`url` 收嚴(R-URL-01);轉址逐跳檢核(R-REDIRECT-01);`opt` 須為一般物件;`url` 無效之訊息由 `invalid url` 改為 `invalid url: must be a https url of facebook.com or fb.watch`;`fp` 事前檢測收嚴(R-FP-01),原訊息 `fp is not a string` 改為 `invalid fp: …`;寫檔失敗之 reject 由原生錯誤改為 `Error('write mp4 fail')`(R-WRITE-01);懸空連結、特殊檔與上層非資料夾之 `fp` 由下載後失敗改為請求前拒收(R-FP-01);外來錯誤值含請求網址之查詢參數值或 cookie 者改為遮蔽後之副本(R-MASK-01).最末段檔名超過 255 與取不到狀態之 `fp` 改為請求前拒收(新訊息 `invalid fp: file name too long`;過長檔名且上層為檔案時訊息亦為此)(R-FP-01);持有共用連線資源之外來錯誤值改回副本(R-MASK-01).詳見 README〈Breaking changes〉.

`1.0.93` 之後之版本(wsemi 1.9.128):寫檔失敗之 `err.code` 於下載期間路徑變為資料夾、連結者由 `undefined` 改為 `EISDIR`、`EINVAL`;Windows 上層資料夾之名稱為保留裝置名或以點、空白結尾者由照寫改為於請求之前拒絕(R-FP-01).

`1.0.96` 之後之版本:`funProg` 之失敗不再影響下載,故不能以拋錯中止(R-PROG-01);末次進度固定為實際位元組數,`Content-Length` 只收純十進位(R-PROG-01);下載期間變成連結之 `fp` 由跟進改為拒絕,連結之去處以呼叫時為準,其實際路徑須通過同一檢測(R-WRITE-01、R-FP-01);檔首改依品牌判定且提前(R-MP4-01);影片網址依序取第一個有效者,只有 `hd` 之頁面可下載,原生 `SyntaxError` 與相對網址之 `fetch mp4 fail: …` 改為 `no video url found in page`(R-PARSE-01);204、205 由原生 `TypeError` 改為固定訊息(R-MP4-01);轉址本體取消失敗不再使呼叫失敗(R-BODY-01).詳見 README〈Breaking changes〉.

`1.0.98` 之後之版本:`"src"` 欄改取整個值並於解碼後判定,取第一個有效者(R-PARSE-01);印出之 `funProg` 失敗不遮長度未滿 4 字元之值(R-MASK-01).詳見 README〈Breaking changes〉.

`1.0.99` 之後之版本:相對之 `fp` 依呼叫當下之工作目錄(R-FP-02);事件被攔下之中止由照常完成改為取消(R-ABORT-01);開頭為舊式名稱之未知實體原樣保留(R-PARSE-01).詳見 README〈Breaking changes〉.
