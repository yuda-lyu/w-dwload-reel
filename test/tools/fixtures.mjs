//本機夾具: 假的reel頁面、假mp4、記錄型fetch替身(不連網, 不保留cookie之值)
import fs from 'fs'
import path from 'path'


//假cookie(測試用假值), 僅作比對用
const OPT_COOKIE = 'c_user=0; xs=0'


const URL_VIDEO = 'https://video.xx.fbcdn.net/v/t42.1790-2/video.mp4'


//escapeForPage, 頁面內嵌之網址以JSON字串形式出現('/'寫為'\/')
const escapeForPage = (u) => u.replace(/\//g, '\\/')


//genPage, 產生假頁面; 各欄可選擇省略或給非法之跳脫序列
function genPage(opt = {}) {
    const {
        sd = URL_VIDEO,
        hd = null,
        duration = '"playable_duration_in_ms":12345',
        title = 'a title',
        thumbnail = '"preferred_thumbnail":{"image":{"uri":"https:\\/\\/scontent.xx.fbcdn.net\\/t.jpg"',
    } = opt
    let parts = []
    if (title !== null) {
        parts.push(`<meta name="description" content="${title}">`)
    }
    parts.push('<script>')
    if (sd !== null) {
        parts.push(`"browser_native_sd_url":"${escapeForPage(sd)}",`)
    }
    if (hd !== null) {
        parts.push(`"browser_native_hd_url":"${escapeForPage(hd)}",`)
    }
    if (duration !== null) {
        parts.push(`${duration},`)
    }
    if (thumbnail !== null) {
        parts.push(`${thumbnail}`)
    }
    parts.push('</script>')
    return parts.join('\n')
}


//genMp4, 假mp4: 檔首為ftyp box(brand isom), 其餘以位置相依之位元組填滿(便於比對內容未錯位)
function genMp4(size = 4096) {
    const buf = Buffer.alloc(size)
    buf.writeUInt32BE(24, 0)
    buf.write('ftypisom', 4, 'latin1')
    for (let i = 12; i < size; i++) {
        buf[i] = (i * 31 + 7) % 251
    }
    return buf
}


//installFakeFetch, 以handler(u, init)取代globalThis.fetch; 只記錄cookie之有無與是否為呼叫端所給者, 不保留值
function installFakeFetch(handler) {
    const calls = []
    const original = globalThis.fetch
    globalThis.fetch = async (u, init = {}) => {
        const headers = new Headers(init.headers || {})
        const cookie = headers.get('cookie')
        const call = {
            url: String(u),
            redirect: init.redirect || 'follow',
            cookie: cookie === null ? 'none' : (cookie === OPT_COOKIE ? 'opt' : 'other'),
        }
        calls.push(call)
        return handler(call.url, init)
    }
    return {
        calls,
        restore() {
            globalThis.fetch = original
        },
    }
}


//respond, 假fetch之回應
const respondHtml = (body) => new Response(body, { status: 200, headers: { 'content-type': 'text/html' } })
const respondMp4 = (buf) => new Response(buf, { status: 200, headers: { 'content-length': String(buf.length) } })
const respondRedirect = (location, status = 302) => new Response(null, { status, headers: location === null ? {} : { location } })


//tmpDir, 測試專屬暫存夾(test/_tmp/<案名>)
function tmpDir(name) {
    const d = path.join('test', '_tmp', name)
    fs.rmSync(d, { recursive: true, force: true })
    fs.mkdirSync(d, { recursive: true })
    return d
}


export {
    OPT_COOKIE,
    URL_VIDEO,
    genPage,
    genMp4,
    installFakeFetch,
    respondHtml,
    respondMp4,
    respondRedirect,
    tmpDir
}
