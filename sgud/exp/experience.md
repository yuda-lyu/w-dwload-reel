# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.過長時抽出舊者為`experience_<年月日>.md`,並於本檔註明何時抽出.

## 2026-12-05 憑證與網域收嚴

- 內建 `fetch` 對含換行之標頭值拋出之 `TypeError` 訊息會帶出整個值;凡把呼叫端字串放進標頭者須先於入口檢核字元,不能依賴 `fetch` 拒收.
- 預設跟隨轉址(`redirect: 'follow'`)時,跟隨發生在 `fetch` 內部,測試替身看不到後續請求;要驗每一跳須改 `redirect: 'manual'` 自行跟隨.Node 之 `manual` 回應帶實際狀態碼與 `Location`(非瀏覽器之 opaque-redirect).以本機伺服器驗時,同時掛拒絕非回送位址連線之守門,否則舊版或退化版會直接連到真主機.
- `dist` 為壓縮碼,以「鍵名=值」掃描憑證時,短鍵名(`sb`、`fr`、`xs`)會誤中壓縮後之變數指派;兩組鍵名之樣式須以字串字面值起首為條件.
- 處理含憑證之檔時:不直接讀檔、`git diff`、`git show`(值會進紀錄);以只印鍵名與長度之遮蔽腳本檢視,修前版鏡像把值換成假值後再落檔,不複製原檔作改前副本.

## 2026-12-16 存檔路徑檢測與原子寫入

- wsemi `fsWriteBufferAtomic` 自行遞迴建立上層資料夾(跟進連結)並以結果回報建夾與寫入之失敗,不必另行 `fsIsFolder`+`fsCreateFolder`;另建一份判斷反而容易漏給 `followLink`(同族套件曾因此使 junction 上層一律被拒).
- 原子寫入不經連結寫入、且以新檔取代舊檔:改用前須列出與直接寫入不同之情形(指向檔案之連結、懸空連結、裝置與管道、硬連結、權限),要保留者自行處理(本套件只保留「指向既存檔之連結」).
- Windows 無建立檔案符號連結權限時(`EPERM`),連結路由以暫換 `fs.lstatSync`、`fs.realpathSync` 驗(wsemi 與本套件同一個 `fs` 物件);懸空 junction 可用真連結驗.
- 「被占用」之寫入失敗可用 `fs.openSync(fp, fs.constants.O_RDONLY | 0x10000000)`(不共用持檔)重現;「寫到一半」以暫換 `fs.writeFileSync` 寫部分後拋 `ENOSPC` 重現(改前碼會把舊檔截斷成部分內容).
- Windows 之 `statSync`:懸空 junction、指向檔案之 junction 回 `ENOENT`,junction 循環回 `ELOOP`,`lstatSync` 皆回連結本身;上層為檔案時 `stat(上層檔/x)` 回 `ENOENT`(非 `ENOTDIR`).事前判定上層須逐層向上查既存者,不能依錯誤碼.

## 2026-12-17 自寫輔助改用 wsemi

- 換掉自寫判定前,把「改前實作」(取自改前副本並附匯出)與新實作對同一批情境各跑一次比回傳值,不手抄判定;另以 `fs` 之替身讓 `statSync`／`lstatSync` 拋各種錯誤碼,才看得到「取不到狀態」之新增拒收.
- `getDiagSecrets` 之 `urls` 會把整串網址列為秘密;只要查詢值時,把查詢字串改掛虛擬主機.改掛法會丟失兩類細微寫法(`#` 前之尾端空白被 URL 解析器當整串尾端剔除;非 http(s) 之網址與虛擬主機之編碼集合不同),以模糊輸入比對「舊清單 ⊆ 新清單」才抓得到,原字面與解析後之 `search` 各掛一條即全包含.
- Windows 之 `statSync`:父段名稱非法或過長回 `ENOENT`(事前檢查放行,寫入時才失敗),整段路徑超過約 32767 回 `ENAMETOOLONG`、`pagefile.sys` 類回 `EPERM`(事前拒收).

## 2026-12-16 外來錯誤值之遮蔽

- Node 24 內建 `fetch`:串流中途斷線之錯誤(`TypeError: terminated`)不帶網址;但相對網址(`Failed to parse URL from …`)與帶帳密之網址(`Request cannot be constructed …`)之訊息帶整個網址含查詢參數;狀態文字由伺服器決定,可回顯請求目標與 cookie.
- wsemi `getDiagSecrets({ urls })` 只把名稱像憑證之查詢鍵(如 `token`)之值列入對外清單,簽章類鍵(`oh`、`oe`)不列;要遮全部查詢值須自行抽出後以 `values` 傳入.`values` 長度未滿 4 者不列(wsemi 之規則).`urlParse` 只取 `=` 後第一段,不適用於抽取秘密.
- 同一測試內兩次安裝全域替身(如假 `fetch`)而只靠 `afterEach` 卸最後一個,會把前一個留在 `globalThis`,後續他檔之案得到假回應而非自己的伺服器(症狀像產品壞了).各次安裝各自以 `finally` 卸除.
