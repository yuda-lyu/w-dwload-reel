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
| 2026-12-29 | 自有套件 | wsemi `fsChkFileTarget` | #11 承接 #10:1.9.128 發布版已連上層各段一併判定,本套件之限制消失 | `sgud/state/state.md`;`test/unit-fp-write.test.mjs` 同名案改為請求前即拒 |
| 2026-12-29 | 自有套件 | w-dwload-reel(本套件) | #12 `funProg` 之拋錯不再中止下載後,呼叫端沒有任何取消下載之方法.建議加 `opt.signal`(`AbortSignal`):取消時停止請求、釋放本體、不寫檔,以固定訊息或 `signal.reason` reject;各下載套件宜採同一介面 | `sgud/rule/rulebook.md` §3;`src/WDwloadReel.mjs` 之 `emitProg` |
| 2026-12-29 | 自有套件 | wsemi `fsWriteBufferAtomic`、`fsChkFileTarget` | #13 承接 2026-12-16 之 wsemi `fsWriteBufferAtomic` 列:呼叫端自行解析連結時,除解析外還須①只於入口解析一次(寫入時再解析會跟進下載期間才出現之連結)②對實際路徑再檢一次.建議 `fsChkFileTarget` 提供回傳可寫入之實際路徑之形式(檢測與解析一次完成),呼叫端直接把它交給原子寫入 | `src/WDwloadReel.mjs` 之 `getWriteTarget`;`test/unit-fp-write.test.mjs`〈fp為指向檔案之連結〉 |
| 2026-12-29 | 自有套件 | wsemi | #14 自網頁內嵌之指令碼取字串值時,須解開 JS 字串跳脫(`\xXX`、`\'`、`\u{…}` 等非 JSON 之寫法),`JSON.parse` 會拋錯,而 json5 不在執行期相依內.建議提供「解開 JS 字串內容、不合法回失敗值」之函數 | `src/WDwloadReel.mjs` 之 `unescapeJs`;`test/unit-video-url.test.mjs`〈字串跳脫與控制字元〉 |
| 2026-12-30 | 自有套件 | w-dwload-reel(本套件) | #15 承接 #12:`opt.signal` 已加,介面與 w-dwload-file 相同(reject `signal.reason`);w-dwload-dlp 待 wsemi `execProcess` 提供 `opt.signal` 後比照 | `sgud/rule/rulebook.md` R-ABORT-01;`test/api-signal.test.mjs` |
| 2027-01-01 | 自有套件 | wsemi(新增公開函數) | #16 「相對路徑於呼叫當下定案」(posix 只接工作目錄不化簡 `..`、完整路徑與尾端分隔字元者原樣)於 w-image-proc 與本套件各有一份同文之 `toAbsPath`;wsemi 內部已有同義之 `_fsPathAbs` 而未公開,建議公開 | `src/toAbsPath.mjs` |
| 2027-01-01 | 自有套件 | wsemi `htmlDecode` | #17 未知名稱開頭恰為舊式名稱者只解開頭(符合 HTML 文字模式,但解析屬性值或指令碼內字串時非所要);建議提供只解完整具名參照之選項,使呼叫端免包一層 | `src/WDwloadReel.mjs` 之 `decodeEntities` |
| 2027-01-01 | 處置 | #16 | 已採:wsemi 下一版公開 `fsGetAbsPath(fp, opt)`,安裝後改用並移除自寫之 `toAbsPath` | `src/toAbsPath.mjs` |
| 2027-01-01 | 處置 | #17 | 已採:列入 wsemi `htmlDecode` 之選項擴充(只解以分號結尾之完整名稱),有了之後改用 | `src/WDwloadReel.mjs` 之 `decodeEntities` |
| 2027-01-01 | 處置 | 網址秘密之取法 | `toQueryUrls` 維持自寫:改用 wsemi `keepHttpHost` 之清單較短,依本套件之準則不換;中止於請求或讀取失敗時亦查看 `signal`,維持 | `sgud/rule/rulebook.md` R-MASK-01、R-ABORT-01 |
