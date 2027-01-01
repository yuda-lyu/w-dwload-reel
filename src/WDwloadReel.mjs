import fs from 'fs'
import genPm from 'wsemi/src/genPm.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isAbortSignal from 'wsemi/src/isAbortSignal.mjs'
import evem from 'wsemi/src/evem.mjs'
import evEmit from 'wsemi/src/evEmit.mjs'
import htmlDecode from 'wsemi/src/htmlDecode.mjs'
import fsChkFileTarget from 'wsemi/src/fsChkFileTarget.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import fsWriteBufferAtomic from 'wsemi/src/fsWriteBufferAtomic.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiag from 'wsemi/src/getDiag.mjs'
import getDiagSecrets from 'wsemi/src/getDiagSecrets.mjs'
import maskDiagErr from 'wsemi/src/maskDiagErr.mjs'
import toAbsPath from './toAbsPath.mjs'


//DOMAINS_PAGE, url與轉址目標允許之網域(含子網域)
const DOMAINS_PAGE = ['facebook.com', 'fb.watch']


//DOMAINS_COOKIE, 允許附上opt.cookie之網域(含子網域): 依瀏覽器之cookie網域語意只送facebook.com, 不送fb.watch
const DOMAINS_COOKIE = ['facebook.com']


//REDIRECT_STATUS、REDIRECT_MAX, 頁面請求跟隨之轉址狀態碼與次數上限(同fetch規格)
const REDIRECT_STATUS = [301, 302, 303, 307, 308]
const REDIRECT_MAX = 20


//PATTERNS_HD、PATTERNS_SD, 頁面內影片網址之樣式, 依序嘗試(帳本R-PARSE-01); 第1組為整個欄位值, 是否為網址於解碼後才判
//  各樣式只取第一個命中, 其後者可能屬頁面內之其他影片; 帶g者為通用之欄位名(指令碼、圖片亦用), 取第一個有效之命中
const PATTERNS_HD = [
    /"browser_native_hd_url":"([^"]*)"/,
    /"playable_url_quality_hd":"([^"]*)"/,
    /hd_src\s*:\s*"([^"]*)"/,
]
const PATTERNS_SD = [
    /"browser_native_sd_url":"([^"]*)"/,
    /"playable_url":"([^"]*)"/,
    /sd_src\s*:\s*"([^"]*)"/,
    /"src":"([^"]*)/g,
]


//ESCAPES, 反斜線後為下列字母者所代表之字元(JS字串之單字元跳脫, JSON者為其子集)
const ESCAPES = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' }


//HEAD_LEN, 收到前若干位元組即判定是否為mp4(檔首之ftyp box, 實務上不逾百位元組)
const HEAD_LEN = 256


//BRANDS_VIDEO、BRANDS_OTHER, ftyp之品牌: 影片類; 非影片或非mp4者(圖片與圖片序列、JPEG 2000系、純音訊). 以已知清單處理, 未列者為不明品牌(帳本R-MP4-01)
const BRANDS_VIDEO = [
    'isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'iso7', 'iso8', 'iso9', 'mp41', 'mp42', 'mp4v', 'avc1',
    'dash', 'cmfc', 'M4V ', 'MSNV', 'f4v ', '3gp4', '3gp5', '3gp6', '3g2a', 'qt  ',
]
const BRANDS_OTHER = [
    'heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'mif2', 'msf1', 'miaf', 'avif', 'avis', 'avci', 'avcs',
    'vvic', 'vvis', 'jpeg', 'jpgs', 'jxl ', 'crx ', 'j2ki', 'j2ks', 'j2is', 'jp2 ', 'jpx ', 'jpxb', 'jpm ', 'mjp2', 'mj2s',
    'M4A ', 'M4B ', 'M4P ', 'F4A ', 'F4B ', 'aax ', 'aaxc',
]


//MSG_PROG, funProg失敗時印出之固定訊息
const MSG_PROG = '[w-dwload-reel] opt.funProg threw or rejected: the download is not affected, and only the first failure is reported'


//inDomains, 主機是否為清單網域本身或其子網域
const inDomains = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`))


//toPageUrl, 解析並檢核網址: https、不帶帳號密碼、主機屬DOMAINS_PAGE; 不合回null
const toPageUrl = (v, base) => {
    let u
    try {
        u = new URL(v, base)
    }
    catch (err) {
        return null
    }
    if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || !inDomains(u.hostname, DOMAINS_PAGE)) {
        return null
    }
    return u
}


//isCookie, cookie標頭字串只收可印出之ASCII字元: 換行等控制字元會使fetch拋出帶值之錯誤訊息, 於入口擋下
const isCookie = (v) => isestr(v) && v.trim() !== '' && /^[\x20-\x7E]+$/.test(v)


//toQueryUrls, 網址字串(皆已確認可解析)之查詢字串改掛虛擬主機, 供getDiagSecrets之urls以queryValues 'all'取全部查詢值(直接給原網址者整串網址亦列為秘密而整個遮掉); 原字面與解析後字面兩種寫法皆掛
const toQueryUrls = (s) => {
    let list = [s.split('#')[0], new URL(s).search]
    return list.filter((q) => q.includes('?')).map((q) => `http://query.invalid/?${q.slice(q.indexOf('?') + 1)}`)
}


//cookieValuesOf, cookie標頭字串中各組之值(去前後空白與引號)
const cookieValuesOf = (s) => s.split(';').map((p) => p.slice(p.indexOf('=') + 1).trim().replace(/^"|"$/g, ''))


//isLink, 路徑本身是否為連結; 不存在者為false
const isLink = (fp) => {
    try {
        return fs.lstatSync(fp).isSymbolicLink()
    }
    catch (err) {
        return false
    }
}


//getWriteTarget, 檢測fp並決定寫入之路徑(帳本R-FP-01、R-WRITE-01), 回{ msg, fpw }: msg為''代表可寫, 否則為固定訊息; fpw為寫入之路徑, fp為指向既存檔之連結者為其實際路徑(原子寫入本身不經連結寫入), 其實際路徑亦須通過同一檢測
//  只於入口判定一次: 其後才變成連結之路徑由原子寫入拒收(EINVAL), 不跟進
const getWriteTarget = (fp) => {
    let msg = fsChkFileTarget(fp)
    if (msg !== '' || !isLink(fp)) {
        return { msg, fpw: fp }
    }
    try {
        let fpw = fs.realpathSync(fp)
        return { msg: fsChkFileTarget(fpw), fpw }
    }
    catch (err) {
        return { msg: 'invalid fp: must be a file or not exist' } //取不到實際路徑: 無從確認寫至何處
    }
}


//release, 放棄未讀完之回應本體(或其reader)以釋放連線; 不等待, 取消本身之失敗不影響結果
const release = (body) => {
    if (body) {
        body.cancel().catch(() => {})
    }
}


//decodeEntities, 解開頁面之HTML實體: 只解以分號結尾者(網址之'&copy=1'等不是實體), 逐一解而不重掃, 故'&amp;#x26;'只解一層
//  開頭恰為舊式名稱(可省分號者)之未知名稱, htmlDecode只解其前段而留下其餘與分號(如'&notarealentity;'解為'¬arealentity;'): 整個原樣保留
const decodeEntities = (s) => s.replace(/&(?:#\d+|#[xX][\da-fA-F]+|[a-zA-Z][\da-zA-Z]*);/g, (m) => {
    let d = htmlDecode(m)
    return d === ';' || !d.endsWith(';') ? d : m
})


//unescapeJs, 解開JS字串內容之跳脫; 含不合法者(位數不足之\x與\u、逾上限之碼位、數字跳脫、結尾之反斜線)回null
const unescapeJs = (s) => {
    let ok = true
    let r = s.replace(/\\(?:u\{([\da-fA-F]+)\}|u([\da-fA-F]{4})|x([\da-fA-F]{2})|([^ux\d]))?/g, (m, cp, u, x, c) => {
        if (c !== undefined) {
            return ESCAPES[c] || c
        }
        let n = parseInt(cp || u || x, 16)
        if (!(n <= 0x10FFFF)) { //無任何組命中者為NaN
            ok = false
            return ''
        }
        return String.fromCodePoint(n)
    })
    return ok ? r : null
}


//isHttp, 是否可解析為http或https之網址
const isHttp = (s) => {
    try {
        return ['https:', 'http:'].includes(new URL(s).protocol)
    }
    catch (err) {
        return false
    }
}


//findVideoUrl, 依序嘗試各樣式, 回第一個解碼後為http(s)網址者(tab與換行依URL標準去除), 皆無則回''
const findVideoUrl = (data, patterns) => {
    for (let p of patterns) {
        for (let m of p.global ? data.matchAll(p) : [data.match(p)]) {
            let v = m === null ? null : unescapeJs(m[1])
            if (v === null) {
                continue
            }
            v = v.replace(/[\t\r\n]/g, '')
            if (isHttp(v)) {
                return v
            }
        }
    }
    return ''
}


//isMp4Head, 檔首是否為mp4(ISO base media file format)之ftyp box且品牌屬影片: 主品牌為非影片類者否; 主品牌為影片類, 或相容品牌含影片類、或不含非影片類者是(不明品牌不判為無效)
const isMp4Head = (buf) => {
    let textAt = (i) => buf.toString('latin1', i, i + 4)
    if (buf.length < 12 || textAt(4) !== 'ftyp') {
        return false
    }
    let brands = [textAt(8)]
    if (BRANDS_OTHER.includes(brands[0])) {
        return false
    }

    //相容品牌, 自第16位元組起(第12至15位元組為次版本)至該box結尾
    let end = Math.min(buf.readUInt32BE(0), buf.length)
    for (let i = 16; i + 4 <= end; i += 4) {
        brands.push(textAt(i))
    }
    return brands.some((b) => BRANDS_VIDEO.includes(b)) || !brands.some((b) => BRANDS_OTHER.includes(b))
}


//dwloadReel, 下載本體: 輸入皆已檢測; signal中止後之失敗值由呼叫端換為其reason
async function dwloadReel(urlPage, fpw, { funProg, cookie, signal, syncAbort }) {

    //sentUrls, 本次請求過之網址(各跳頁面網址與影片網址); 外來錯誤值交出前以其全部查詢參數值與cookie為秘密遮蔽(帳本R-MASK-01)
    let sentUrls = []
    let getSecrets = () => {
        let values = cookie === null ? [] : [cookie, ...cookieValuesOf(cookie)]
        return getDiagSecrets({ urls: sentUrls.flatMap(toQueryUrls), values }, { queryValues: 'all' })
    }
    let maskOut = (v) => maskDiagErr(v, getSecrets())

    //emitProg, 回報進度: funProg拋出任何值或回傳之Promise被拒皆由evEmit攔下, 不影響下載與其後之回報(帳本R-PROG-01); 每次下載只印第1次之失敗, 所附之原錯誤經遮蔽
    //  清單同其他外來錯誤(reject): getDiag預設用之detail清單不設長度下限, 會遮去訊息內之一般文字
    let diag = getDiag({ logDetail: true }, { secrets: () => getSecrets().reject })
    let told = false
    let funError = (err) => {
        if (!told) {
            told = true
            diag(MSG_PROG, undefined, () => err)
        }
    }
    let ev = evem()
    if (funProg !== null) {
        ev.on('prog', (...args) => funProg(...args))
    }
    let emitProg = (...args) => evEmit(ev, 'prog', args, { funError })

    //external, 執行外來操作(請求、讀取回應), 失敗者以遮蔽後之值拋出(無可遮且不持有共用連線資源者為原物件)
    //  每次操作結束(收到資料或失敗)即查看使用端之signal, 已中止者以中止收場(內容已全數到達者, 中止後仍會讀到結束而不拋錯: 於此停下, 不寫檔)
    //  寫檔前最後一次操作為讀到結束, 其後至寫檔之間沒有等待亦不呼叫使用端之函數
    let external = async (fn) => {
        let r
        try {
            r = await fn()
        }
        catch (err) {
            syncAbort()
            throw maskOut(err)
        }
        syncAbort()
        signal.throwIfAborted()
        return r
    }

    //fetchPage, 逐跳自行跟隨轉址(redirect:'manual'): 每跳之目標皆經toPageUrl檢核, cookie只附於DOMAINS_COOKIE之請求
    let fetchPage = async (u) => {

        //headers, 參數與解析機制來源: https://github.com/victorsouzaleal/fb-downloader-scrapper/blob/main/src/facebook.ts
        let headersBase = {
            'sec-fetch-user': '?1',
            'sec-ch-ua-mobile': '?0',
            'sec-fetch-site': 'none',
            'sec-fetch-dest': 'document',
            'sec-fetch-mode': 'navigate',
            'cache-control': 'max-age=0',
            'authority': 'www.facebook.com',
            'upgrade-insecure-requests': '1',
            'accept-language': 'en-GB,en;q=0.9,tr-TR;q=0.8,tr;q=0.7,en-US;q=0.6',
            'sec-ch-ua': '"Google Chrome";v="89", "Chromium";v="89", ";Not A Brand";v="99"',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/89.0.4389.114 Safari/537.36',
            'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.9'
        }

        for (let hop = 0; ; hop++) {
            let headers = { ...headersBase }
            if (cookie !== null && inDomains(u.hostname, DOMAINS_COOKIE)) {
                headers.cookie = cookie
            }
            sentUrls.push(u.href)
            let res = await external(() => fetch(u.href, { headers, redirect: 'manual', signal }))

            //location, 非轉址或轉址而無Location者原樣回傳(由呼叫端依狀態碼處理)
            let location = REDIRECT_STATUS.includes(res.status) ? res.headers.get('location') : null
            if (location === null) {
                return res
            }
            release(res.body)
            if (hop >= REDIRECT_MAX) {
                throw new Error('too many redirects')
            }
            u = toPageUrl(location, u)
            if (u === null) {
                throw new Error('redirect target is not a https url of facebook.com or fb.watch')
            }
        }
    }

    //getVideoUrl, 取頁面內之影片網址, 有hd者優先
    let getVideoUrl = async (u) => {

        //pm
        let pm = genPm()

        //fetch
        fetchPage(u)
            .then((res) => {

                //check
                if (!res.ok) {
                    release(res.body)
                    throw new Error(`HTTP ${res.status} ${maskOut(res.statusText)}`)
                }

                return external(() => res.text())
            })
            .then((data) => {

                data = decodeEntities(data)

                //check, 只取下載所需之欄位(標題、縮圖、長度等缺漏或格式不合不影響下載)
                let v = findVideoUrl(data, PATTERNS_HD) || findVideoUrl(data, PATTERNS_SD)
                if (v !== '') {
                    pm.resolve(v)
                }
                else {
                    pm.reject('no video url found in page')
                }

            })
            .catch((err) => {
                pm.reject(err)
            })

        return pm
    }

    //target, 解析FB頁面取得mp4直連
    let target
    try {
        target = await getVideoUrl(urlPage)
    }
    catch (err) {
        return Promise.reject(err)
    }

    //fetch
    sentUrls.push(target)
    let res
    try {
        res = await external(() => fetch(target, { signal }))
    }
    catch (err) {
        return Promise.reject(`fetch mp4 fail: ${err.message}`)
    }

    //check
    if (!res.ok) {
        release(res.body)
        return Promise.reject(`HTTP ${res.status} ${maskOut(res.statusText)}`)
    }

    //check, 204、205等成功而沒有本體之回應
    if (!res.body) {
        return Promise.reject('video response has no body')
    }

    //total, Content-Length未必提供, 只收純十進位數字之安全整數, 其餘視為未知之0(中段不觸發funProg, 最後仍補100%)
    let cl = res.headers.get('content-length')
    let total = /^\d+$/.test(cl) && Number.isSafeInteger(Number(cl)) ? Number(cl) : 0

    //讀取串流並計算進度
    let reader = res.body.getReader()
    let chunks = []
    let received = 0
    let progPre = -1
    let headChecked = false
    try {
        while (true) {
            let { done, value } = await external(() => reader.read())
            if (!done) {
                chunks.push(value)
                received += value.length
            }

            //check mp4 head, 避免HTML錯誤頁面或非mp4回應被當mp4寫入; 收到HEAD_LEN即判(不足者收完才判), 不合者不下載其餘
            if (!headChecked && (done || received >= HEAD_LEN)) {
                headChecked = true
                let head = Buffer.concat(chunks, Math.min(received, HEAD_LEN)) //只複製所需之前段(首塊可能很大)
                if (!isMp4Head(head)) {
                    throw `downloaded but not valid mp4 (first 16 bytes: ${head.toString('hex', 0, 16)})` // eslint-disable-line no-throw-literal
                }
            }
            if (done) {
                break
            }

            //funProg, 整數百分比變動才觸發避免高頻
            if (total > 0) {
                let prog = Math.min(received / total * 99, 99) //預留1%給最後寫入完成補足; Content-Length小於實際大小者亦不逾99
                let progInt = Math.floor(prog)
                if (progInt > progPre) {
                    progPre = progInt
                    emitProg(prog, received, total)
                }
            }
        }
    }
    catch (err) {
        release(reader)
        return Promise.reject(err)
    }

    //buf
    let buf = Buffer.concat(chunks)

    //write, 原子寫入: 上層資料夾不存在即遞迴建立(跟進連結), 失敗不留半檔、不動既有之檔; 建夾與寫入之結果一併檢查
    chkFsResult(fsWriteBufferAtomic(fpw, buf), 'write mp4 fail')

    //funProg, 最終補100%(涵蓋無Content-Length時中段未觸發的情況), 大小為實際位元組數
    emitProg(100, buf.length, buf.length)

    return 'ok'
}


/**
 * 下載Facebook Reel為mp4檔案至本機指定位置
 *
 * 本套件不內建任何cookie；需要登入狀態之頁面由呼叫端以opt.cookie提供自己的cookie。
 * 影片內容於收到前256位元組時即判定是否為mp4(檔首ftyp box之品牌)，不合者停止下載並reject，不寫檔。
 * 頁面請求自行逐跳跟隨轉址(至多20次)，每一跳之目標皆須通過url之檢核，不合即reject且不向其發請求。
 *
 * @param {String} url 輸入Facebook Reel網址字串，須為https、主機為facebook.com或fb.watch(含子網域)且不帶帳號密碼；不合即reject，不發任何請求
 * @param {String} fp 輸入儲存video(*.mp4)檔案路徑字串。請求前檢測(同wsemi fsChkFileTarget)：須非空白、不含NUL、不以分隔字元結尾、最末段為合法之單一檔名〔各平台一律套Windows之規則〕且不超過255(Windows以UTF-16碼元計，其他平台以UTF-8位元組計)；既存者須為一般檔(資料夾、指向資料夾之連結、懸空連結、連結循環、FIFO、裝置檔皆拒)；相對路徑依呼叫當下之工作目錄，下載期間切換工作目錄不影響寫到何處。呼叫時為指向既存檔之連結者寫至其所指之檔，該檔之實際路徑亦須通過同一檢測；不存在者其最近之既存上層須為資料夾(上層為檔案〔含間接〕、懸空連結或連結循環者拒)；讀不到狀態者(權限不足、被系統占用等)亦拒；Windows上各段資料夾之名稱為保留裝置名或以點、空白結尾者亦拒。不合即reject固定訊息，不發任何請求。上層資料夾不存在者自動建立(指向資料夾之junction、連結照常寫入)。上層各段之名稱非法或過長、無寫入權限、唯讀或被占用之目標、磁碟滿等只能於寫入時得知
 * @param {Object} [opt={}] 輸入設定物件，預設{}；undefined、null視為未給，其餘須為一般物件
 * @param {Function} [opt.funProg=null] 輸入回傳進度函數，傳入參數為prog代表進度百分比(0~100)、nn代表當前已下載bytes、na代表全部須下載bytes，Content-Length非純十進位數字或未提供者只於完成時回報一次，寫入成功後固定以(100, 實際bytes, 實際bytes)回報。不影響下載：拋錯或回傳之Promise被拒時，下載與其後之回報照常，每次下載只以console.log印出第1次之失敗(固定訊息，附遮蔽後之原錯誤)，故不能以拋錯中止下載(取消用opt.signal)，預設null
 * @param {String} [opt.cookie=null] 輸入呼叫端自己的cookie標頭字串(非空且只含可印出之ASCII字元)，只附於主機為facebook.com(含子網域)之頁面請求，不送往fb.watch、影片下載網址或其他網域；未給(undefined、null)不送任何cookie，給了而無效即reject，預設null
 * @param {AbortSignal} [opt.signal=null] 輸入取消下載用之AbortSignal。寫檔之前中止即取消：停止請求並釋放連線、不再回報進度、不寫檔且既有之檔不變，reject值為signal.reason(原值，abort()未給者為名稱'AbortError'之DOMException)；呼叫時已中止者不發任何請求。寫檔之後(含最後一次進度回報內)才中止者不影響結果。abort事件被較早加在signal上之監聽器以stopImmediatePropagation攔下者，於下一次收到資料後(至遲寫檔前)察覺，同樣取消。落定後不在signal上留監聽，可供多次下載共用。給了而非AbortSignal即reject 'invalid opt.signal: must be an AbortSignal'，預設null
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.funProg無效(非函數或讀取拋錯)而改用預設時輸出警告，須為true才生效，警告不含傳入之值，同一行程只警告一次，預設false
 * @param {Function} [opt.funLog=null] 輸入警告輸出函數，格式為(msg, { fn, reason, key })=>{}，僅opt.debug為true時有用，未給則用console.warn，預設null
 * @returns {Promise} 回傳Promise，resolve回傳'ok'，reject回傳錯誤訊息，由opt.signal取消者為其reason。請求過之網址之查詢參數值與opt.cookie(長度4以上者)於外來錯誤值中以***取代(持有agent、socket等共用連線資源之錯誤值回副本，該資源為'[Object]')。影片以原子寫入就位(同資料夾暫存檔再改名)，寫檔失敗時reject Error('write mp4 fail')(錯誤碼在code：系統錯誤碼，下載期間fp變為資料夾者為'EISDIR'、變為連結者為'EINVAL')，目標檔不會被寫成半檔、既有之檔不變
 * @example
 * import fs from 'fs'
 * import WDwloadReel from './src/WDwloadReel.mjs'
 *
 * async function test() {
 *
 *     //url
 *     let url = 'https://www.facebook.com/reel/3403300299820247'
 *
 *     //fp
 *     let fp = './abc.mp4'
 *
 *     //funProg
 *     let funProg = (prog, nn, na) => {
 *         console.log('prog', `${prog.toFixed(2)}%`, nn, na)
 *     }
 *
 *     //WDwloadReel, cookie由呼叫端自行提供(例如讀環境變數), 勿寫入原始碼或版控
 *     await WDwloadReel(url, fp, {
 *         funProg,
 *         cookie: process.env.FB_COOKIE,
 *     })
 *
 *     //len
 *     let len = fs.statSync(fp).size
 *     console.log('len', len)
 *
 *     console.log('done:', fp)
 * }
 * test()
 *     .catch((err) => {
 *         console.log('catch', err)
 *     })
 * // prog 0.19% 16384 8468825
 * // prog 1.15% 98304 8468825
 * // ...
 * // prog 99.00% 8468825 8468825
 * // prog 100.00% 8468825 8468825
 * // len 8468825
 * // done: ./abc.mp4
 *
 */
async function WDwloadReel(url, fp, opt = {}) {

    //check, url決定請求與cookie送往何處, 不合即拒(先於任何請求)
    let urlPage = isestr(url) ? toPageUrl(url) : null
    if (urlPage === null) {
        return Promise.reject('invalid url: must be a https url of facebook.com or fb.watch')
    }

    //check, fp不可寫者先拒(先於任何請求, 免整支影片下載完才於寫檔時失敗), 訊息不帶值
    let { msg: msgFp, fpw } = getWriteTarget(fp)
    if (msgFp !== '') {
        return Promise.reject(msgFp)
    }

    //fpw, 寫出位置於呼叫當下定案(相對路徑依此時之工作目錄), 下載期間切換工作目錄者不影響
    fpw = toAbsPath(fpw)

    //rd
    let rd = getOptReader('w-dwload-reel', opt)

    //funProg
    let funProg = rd('funProg', null, isfun, 'a function', 'null')

    //cookie, 安全相關鍵: 給了而無效即拒(先於任何請求), 訊息不帶值
    let cookie = null
    try {
        cookie = rd.strict('cookie', null, isCookie, 'a non-empty string of printable ASCII characters')
    }
    catch (err) {
        return Promise.reject(err.message)
    }

    //signal, 給了而無效即拒(當成未給即無法取消)
    let signal = null
    try {
        signal = rd.strict('signal', null, isAbortSignal, 'an AbortSignal')
    }
    catch (err) {
        return Promise.reject(err.message)
    }
    if (signal?.aborted) {
        return Promise.reject(signal.reason)
    }

    //ac, 本次下載自己之中止器, 隨signal中止; signal不直接交給fetch(請求結束後仍會在其上留監聽), 落定即移除本處之監聽
    let ac = new AbortController()
    let onAbort = () => ac.abort()
    //syncAbort, abort事件可被較早之監聽器攔下(stopImmediatePropagation)而不呼叫onAbort: 另於每次收到資料後、寫檔前查看signal
    let syncAbort = () => {
        if (signal?.aborted) {
            ac.abort()
        }
    }
    signal?.addEventListener('abort', onAbort)
    try {
        return await dwloadReel(urlPage, fpw, { funProg, cookie, signal: ac.signal, syncAbort })
    }
    catch (err) {
        return Promise.reject(ac.signal.aborted ? signal.reason : err)
    }
    finally {
        signal?.removeEventListener('abort', onAbort)
    }
}


export default WDwloadReel
