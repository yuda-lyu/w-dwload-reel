# 回饋

本檔記錄工作中發現之可改善事項(紀錄與提案,不代表已修改).欄位:日期、類別、對象、內容、依據.

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-12-05 | 全域技能 | role-coder-for-validate、role-coder-for-test | 檔案含憑證時,現行步驟(改前複製到 `./tmp/pre/`、以 `git diff` 與字元級差異核對、取修前版鏡像)會把值再寫入檔案或對話紀錄.建議加專條:先判斷待改檔是否含憑證;含者改用只印鍵名與長度之遮蔽檢視、以假值替換後才落鏡像、不輸出含刪除行之差異、收尾以片段比對(只印計數)確認未外流 | 本次修正之流程;`sgud/exp/experience.md` 2026-12-05 條 |
| 2026-12-05 | 自有套件 | w-package-tools | 公開庫之發布與建置流程可提供「寫死憑證」掃描(鍵名樣式與常見 token 格式,只回報檔與行號),供各套件之守門測試與發布前檢查共用,免各自撰寫 | `test/tools/credentialScan.mjs`;現行發布前守門只查使用端字樣,不查憑證樣式 |
| 2026-12-16 | 自有套件 | wsemi `fsWriteBufferAtomic`／`fsWriteTextAtomic` | 原子寫入拒收目標為連結者.以它取代 `fs.writeFileSync` 之呼叫端,原本經連結寫入之用法會改為失敗,須各自解析連結(本套件以 `toWriteTarget` 處理).建議提供 `opt.followLink`(寫至連結所指之檔),或於 JSDoc 明列與直接寫入之行為差異(連結、裝置與管道、硬連結、權限、POSIX 唯讀檔) | `src/WDwloadReel.mjs` 之 `toWriteTarget`;`test/unit-fp-write.test.mjs`〈fp為連結〉 |
| 2026-12-16 | 全域技能 | role-coder-for-validate | 「以原子寫入取代直接寫入」屬行為改變,輸入空間表宜列固定之軸(目標為指向檔案之連結、懸空連結、裝置／管道、硬連結、既有檔之權限、唯讀檔於 Windows 與 POSIX 之差異),否則全套測試全綠仍可能使原本成功之呼叫改為失敗 | 本次修正之探針實測與 `sgud/rule/rulebook.md` §3 |
| 2026-12-16 | 自有套件 | wsemi `getDiagSecrets` | 下載類套件之網址常帶簽章查詢參數(鍵名不含 token 等字樣),`urls` 不把其值列入對外清單,各套件因此各寫一份抽取全部查詢值之函數.建議加選項(如 `urlsAllQuery: true`)或另供抽取查詢值之函數;`urlParse` 只取 `=` 後第一段,不可用 | `src/WDwloadReel.mjs` 之 `queryValuesOf`;同族下載套件另有一份 |
| 2026-12-16 | 自有套件 | wsemi | 「可寫入之存檔路徑」之檔案系統面檢查(既存者須為一般檔、不存在者其最近既存上層須為資料夾,含懸空與循環連結)在下載類套件各寫一份;`chkPath` 只看字面.建議 wsemi 收此檢查函數 | `src/WDwloadReel.mjs` 之 `chkFpPlace` |
| 2026-12-17 | 自有套件 | wsemi `getDiagSecrets` | 承接 12-16 之兩列(`urls` 查詢值、`fsChkFileTarget`):1.9.116 已提供,本套件已改用.另建議:`queryValues: 'all'` 下,`;` 分段與含 `@` 之畸形網址片段仍會把恰為 `true`／`false`／`null` 者列入(如 `?x=ab;true`、`?m=a@x/true`),致錯誤訊息中之一般字被取代;建議衍生片段亦套用同一排除.另只要查詢值之呼叫端仍須自行把查詢字串改掛虛擬主機(`urls` 列整串網址),建議提供只取查詢值之來源鍵 | 本套件 `src/WDwloadReel.mjs` 之 `toQueryUrls`;wsemi 之 `src/getDiagSecrets.mjs` 之 `addAllQuery`、`fromUrl` |
| 2026-12-17 | 全域技能 | role-coder-for-validate | 以套件函數取代自寫之「秘密清單／拒收判定」時,建議明列驗法:改前與改後實作對同一批固定種子之模糊輸入各算一次,驗「改前結果 ⊆ 改後結果」;手選案例與既有測試全綠看不出少列 | 本次改用 `getDiagSecrets` 之 `queryValues: 'all'`:初版既有 172 案全綠,4029 個網址之比對抓到 10 項少列(`#` 前尾端空白、非 http(s) 網址之編碼形) |
| 2026-12-16 | 全域技能 | role-coder-for-test | 建議加一條:同一案內多次安裝全域替身(`globalThis.fetch` 等)時各自以 `finally` 卸除,或替身工具拒絕疊裝;否則前一個替身遺留,後跑之他檔得到假回應,紅案訊息指向產品程式而非測試 | 本次 `test/unit-fp-write.test.mjs` 之 `expectEarly` 二次安裝使 9 案假紅 |
| 2026-12-26 | 自有套件 | wsemi `fsChkFileTarget` | #10 只判最末段之檔名;上層資料夾之名稱為保留裝置名或以點、空白結尾者放行,而 1.9.128 起寫檔類函數對路徑任一段皆拒,故以本函數做事前檢測之下載類套件於整個檔案下載完才失敗.建議 win32 上一併判上層各段(同寫檔類函數之判準),或於 JSDoc 註明 | 以 1.9.128 之編譯複本實測:`fsChkFileTarget` 對 `<夾>/CON/a.mp4`、`<夾>/c./a.mp4` 回空字串,`fsWriteBufferAtomic` 對同一路徑回 `invalid fp: must not contain a name that is reserved on Windows or ends with a dot or space`;`test/unit-fp-write.test.mjs`〈Windows上層資料夾之名稱為保留裝置名或以點、空白結尾〉 |
