import fs from 'fs'
import path from 'path'
import genPm from 'wsemi/src/genPm.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import cint from 'wsemi/src/cint.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import fsWriteBufferAtomic from 'wsemi/src/fsWriteBufferAtomic.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiagSecrets from 'wsemi/src/getDiagSecrets.mjs'
import maskDiagErr from 'wsemi/src/maskDiagErr.mjs'


//DOMAINS_PAGE, url與轉址目標允許之網域(含子網域)
const DOMAINS_PAGE = ['facebook.com', 'fb.watch']


//DOMAINS_COOKIE, 允許附上opt.cookie之網域(含子網域): 依瀏覽器之cookie網域語意只送facebook.com, 不送fb.watch
const DOMAINS_COOKIE = ['facebook.com']


//REDIRECT_STATUS、REDIRECT_MAX, 頁面請求跟隨之轉址狀態碼與次數上限(同fetch規格)
const REDIRECT_STATUS = [301, 302, 303, 307, 308]
const REDIRECT_MAX = 20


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


//queryValuesOf, 網址字串中全部查詢參數之值(無「=」者整段即值), 原字面與解析後字面兩種寫法皆取, '+'另取空白形; true、false、null不列(否則錯誤值中同字一併被取代)
const queryValuesOf = (s) => {
    let list = [s]
    try {
        list.push(new URL(s).href)
    }
    catch (err) {
        //解析不了者(相對網址等)只取原字面: 請求不會送出, 錯誤訊息只帶原字面
    }
    let r = []
    for (let u of list) {
        let q = u.split('#')[0]
        let i = q.indexOf('?')
        if (i < 0) {
            continue
        }
        for (let part of q.slice(i + 1).split('&')) {
            let v = part.slice(part.indexOf('=') + 1)
            if (!/^(?:true|false|null)$/i.test(v)) {
                r.push(v, v.replace(/\+/g, ' '))
            }
        }
    }
    return r
}


//cookieValuesOf, cookie標頭字串中各組之值(去前後空白與引號)
const cookieValuesOf = (s) => s.split(';').map((p) => p.slice(p.indexOf('=') + 1).trim().replace(/^"|"$/g, ''))


//entryOf, p所指之項目: 跟連結(stat); 懸空之連結與連結循環(stat失敗)回連結本身(lstat); 不存在或讀不到回null
const entryOf = (p) => {
    try {
        return fs.statSync(p)
    }
    catch (err) {
        //不存在、懸空連結、連結循環或讀不到, 改看連結本身
    }
    try {
        return fs.lstatSync(p)
    }
    catch (err) {
        return null
    }
}


//chkFpPlace, fp之落點檢查(帳本R-FP-01): 既存者須為一般檔; 不存在者其最近之既存上層須為資料夾. 回傳訊息, 可寫者回''
const chkFpPlace = (fp) => {
    let entry = entryOf(fp)
    if (entry !== null) {
        return entry.isFile() ? '' : 'invalid fp: must be a file or not exist'
    }
    for (let d = path.dirname(fp); ; d = path.dirname(d)) {
        entry = entryOf(d)
        if (entry !== null && entry.isDirectory()) {
            return ''
        }
        if (entry !== null || path.dirname(d) === d) {
            return 'invalid fp: must be under a folder'
        }
    }
}


//toWriteTarget, fp為指向既存項目之符號連結者回其實際路徑(改前經連結寫入; 原子寫入本身不經連結寫入其指向), 其餘回原值
const toWriteTarget = (fp) => {
    try {
        return fs.lstatSync(fp).isSymbolicLink() ? fs.realpathSync(fp) : fp
    }
    catch (err) {
        return fp
    }
}


/**
 * 下載Facebook Reel為mp4檔案至本機指定位置
 *
 * 本套件不內建任何cookie；需要登入狀態之頁面由呼叫端以opt.cookie提供自己的cookie。
 * 頁面請求自行逐跳跟隨轉址(至多20次)，每一跳之目標皆須通過url之檢核，不合即reject且不向其發請求。
 *
 * @param {String} url 輸入Facebook Reel網址字串，須為https、主機為facebook.com或fb.watch(含子網域)且不帶帳號密碼；不合即reject，不發任何請求
 * @param {String} fp 輸入儲存video(*.mp4)檔案路徑字串。請求前檢測：須非空白、不含NUL、不以分隔字元結尾、最末段為合法之單一檔名〔各平台一律套Windows之規則〕；既存者須為一般檔(資料夾、指向資料夾之連結、懸空連結、連結循環、FIFO、裝置檔皆拒)；不存在者其最近之既存上層須為資料夾(上層為檔案〔含間接〕、懸空連結或連結循環者拒)。不合即reject固定訊息，不發任何請求。上層資料夾不存在者自動建立(指向資料夾之junction、連結照常寫入)。路徑過長、父段非法、無寫入權限、唯讀或被占用、磁碟滿等只能於寫入時得知
 * @param {Object} [opt={}] 輸入設定物件，預設{}；undefined、null視為未給，其餘須為一般物件
 * @param {Function} [opt.funProg=null] 輸入回傳進度函數，傳入參數為prog代表進度百分比(0~100)、nn代表當前已下載bytes、na代表全部須下載bytes，預設null
 * @param {String} [opt.cookie=null] 輸入呼叫端自己的cookie標頭字串(非空且只含可印出之ASCII字元)，只附於主機為facebook.com(含子網域)之頁面請求，不送往fb.watch、影片下載網址或其他網域；未給(undefined、null)不送任何cookie，給了而無效即reject，預設null
 * @returns {Promise} 回傳Promise，resolve回傳'ok'，reject回傳錯誤訊息。請求過之網址之查詢參數值與opt.cookie(長度4以上者)於外來錯誤值中以***取代。影片以原子寫入就位(同資料夾暫存檔再改名)，寫檔失敗時reject Error('write mp4 fail')(系統錯誤時系統錯誤碼在code，其餘code為undefined)，目標檔不會被寫成半檔、既有之檔不變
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
 * // prog 1.00% 23456 2345678
 * // prog 2.00% 46912 2345678
 * // ...
 * // prog 99.00% 2322221 2345678
 * // prog 100.00% 2345678 2345678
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
    let msgFp = chkPath(fp, 'fp', { nonBlank: true, file: true }) || chkFpPlace(fp)
    if (msgFp !== '') {
        return Promise.reject(msgFp)
    }

    //rd
    let rd = getOptReader('w-dwload-reel', opt)

    //funProg
    let funProg = rd('funProg', null, isfun, 'a function', 'null')
    let bFunProg = isfun(funProg)

    //cookie, 安全相關鍵: 給了而無效即拒(先於任何請求), 訊息不帶值
    let cookie = null
    try {
        cookie = rd.strict('cookie', null, isCookie, 'a non-empty string of printable ASCII characters')
    }
    catch (err) {
        return Promise.reject(err.message)
    }

    let isMp4 = (buf) => {
        //mp4 magic: bytes 4..7 = 'ftyp' (ISO base media file type box), 再驗 bytes 8..11 為常見 mp4 brand, 排除 JPEG2000 等其他 ftyp 容器格式
        if (buf.length < 12) {
            return false
        }
        if (buf.slice(4, 8).toString('ascii') !== 'ftyp') {
            return false
        }
        let brand = buf.slice(8, 12).toString('ascii')
        return ['isom', 'mp41', 'mp42', 'avc1', 'iso2', 'iso5', 'iso6', 'mp4v'].includes(brand)
    }

    //sentUrls, 本次請求過之網址(各跳頁面網址與影片網址); 外來錯誤值交出前以其全部查詢參數值與cookie為秘密遮蔽(帳本R-MASK-01)
    let sentUrls = []
    let maskOut = (v) => {
        let values = sentUrls.flatMap(queryValuesOf)
        if (cookie !== null) {
            values.push(cookie, ...cookieValuesOf(cookie))
        }
        return maskDiagErr(v, getDiagSecrets({ values }))
    }

    //external, 執行外來操作(請求、讀取回應), 失敗者以遮蔽後之值拋出(無可遮者為原物件)
    let external = async (fn) => {
        try {
            return await fn()
        }
        catch (err) {
            throw maskOut(err)
        }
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
            let res = await external(() => fetch(u.href, { headers, redirect: 'manual' }))

            //location, 非轉址或轉址而無Location者原樣回傳(由呼叫端依狀態碼處理)
            let location = REDIRECT_STATUS.includes(res.status) ? res.headers.get('location') : null
            if (location === null) {
                return res
            }
            if (res.body) {
                await external(() => res.body.cancel())
            }
            if (hop >= REDIRECT_MAX) {
                throw new Error('too many redirects')
            }
            u = toPageUrl(location, u)
            if (u === null) {
                throw new Error('redirect target is not a https url of facebook.com or fb.watch')
            }
        }
    }

    let getRealData = async (u) => {

        //pm
        let pm = genPm()

        //parseString
        let parseString = (string) => {
            return JSON.parse(`{"text": "${string}"}`).text
        }

        //fetch
        fetchPage(u)
            .then((res) => {

                //check
                if (!res.ok) throw new Error(`HTTP ${res.status} ${maskOut(res.statusText)}`)

                return external(() => res.text())
            })
            .then((data) => {

                data = data.replace(/&quot;/g, '"').replace(/&amp;/g, '&')
                let sdMatch = data.match(/"browser_native_sd_url":"(.*?)"/) || data.match(/"playable_url":"(.*?)"/) || data.match(/sd_src\s*:\s*"([^"]*)"/) || data.match(/(?<="src":")[^"]*(https:\/\/[^"]*)/)
                let hdMatch = data.match(/"browser_native_hd_url":"(.*?)"/) || data.match(/"playable_url_quality_hd":"(.*?)"/) || data.match(/hd_src\s*:\s*"([^"]*)"/)

                //check, 只取下載所需之欄位(標題、縮圖、長度等缺漏或格式不合不影響下載)
                if (sdMatch && sdMatch[1]) {
                    let result = {
                        sd: parseString(sdMatch[1]),
                        hd: hdMatch && hdMatch[1] ? parseString(hdMatch[1]) : '',
                    }
                    pm.resolve(result)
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

    //getRealData, 解析FB頁面取得mp4直連
    let info
    try {
        info = await getRealData(urlPage)
    }
    catch (err) {
        return Promise.reject(err)
    }

    //check, 須有hd或sd其中之一
    if (!info.hd && !info.sd) {
        return Promise.reject('can not get hd/sd mp4 url (reel may be private/deleted/FB changed)')
    }

    //target, 優先hd
    let target = info.hd || info.sd

    //fetch
    sentUrls.push(target)
    let res
    try {
        res = await external(() => fetch(target))
    }
    catch (err) {
        return Promise.reject(`fetch mp4 fail: ${err.message}`)
    }

    //check
    if (!res.ok) {
        return Promise.reject(`HTTP ${res.status} ${maskOut(res.statusText)}`)
    }

    //total, Content-Length未必提供, 取不到視為0(中段不觸發funProg, 最後仍補100%)
    let total = cint(res.headers.get('content-length'))

    //讀取串流並計算進度
    let reader = res.body.getReader()
    let chunks = []
    let received = 0
    let progPre = -1
    while (true) {
        let { done, value } = await external(() => reader.read())
        if (done) {
            break
        }
        chunks.push(value)
        received += value.length

        //funProg, 整數百分比變動才觸發避免高頻
        if (bFunProg && total > 0) {
            let prog = (received / total) * 99 //預留1%給最後寫入完成補足
            let progInt = Math.floor(prog)
            if (progInt > progPre) {
                progPre = progInt
                funProg(prog, received, total)
            }
        }
    }

    //buf
    let buf = Buffer.concat(chunks)

    //check mp4 magic, 避免HTML錯誤頁面或非mp4回應被當mp4寫入
    if (!isMp4(buf)) {
        return Promise.reject(`downloaded but not valid mp4 (first 16 bytes: ${buf.slice(0, 16).toString('hex')})`)
    }

    //write, 原子寫入: 上層資料夾不存在即遞迴建立(跟進連結), 失敗不留半檔、不動既有之檔; 建夾與寫入之結果一併檢查
    chkFsResult(fsWriteBufferAtomic(toWriteTarget(fp), buf), 'write mp4 fail')

    //funProg, 最終補100%(涵蓋無Content-Length時中段未觸發的情況)
    if (bFunProg) {
        let na = total || buf.length
        funProg(100, na, na)
    }

    return 'ok'
}


export default WDwloadReel
