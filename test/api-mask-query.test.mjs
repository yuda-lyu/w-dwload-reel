//請求過之網址之查詢參數值與opt.cookie不得出現於reject值(帳本R-MASK-01)
//真實路徑之案: 本機HTTP伺服器與Node內建fetch(替身只改寫目標位址), 伺服器把收到之請求目標與cookie回顯於狀態列之原因字串
//替身之案: 本機無法由真實連線產生帶網址之串流錯誤, 改以假回應之串流拋出帶網址之錯誤, 僅驗該出口之遮蔽
import assert from 'assert'
import fs from 'fs'
import http from 'http'
import path from 'path'
import util from 'util'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { genPage, genMp4, installFakeFetch, respondHtml, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'
const HOST_VIDEO = 'video.xx.fbcdn.net'
const COOKIE = 'c_user=0; xs=fake-session-value'


describe('api mask query', function() {
    let fd
    let net
    let srv
    let base
    let fetchOriginal
    let mp4
    let route
    let fake
    let nOut = 0

    before(async function() {
        fd = tmpDir('api-mask-query')
        net = installNetGuard()
        mp4 = genMp4(4096)

        //伺服器: 路徑為/<原主機>/<原路徑>, 依當案之route回應
        srv = http.createServer((req, res) => {
            const m = /^\/([^/]+)(\/.*)$/.exec(req.url)
            route(m[1], m[2], req, res)
        })
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        base = `http://127.0.0.1:${srv.address().port}`

        //fetch替身只改寫位址; 帶帳密之網址原樣交給內建fetch(於連線前即拋錯, 用其原生訊息)
        fetchOriginal = globalThis.fetch
        globalThis.fetch = (u, init) => {
            const x = new URL(String(u))
            if (x.username !== '') {
                return fetchOriginal(u, init)
            }
            return fetchOriginal(`${base}/${x.host}${x.pathname}${x.search}`, init)
        }
    })

    after(async function() {
        globalThis.fetch = fetchOriginal
        srv.closeAllConnections()
        await new Promise((resolve) => srv.close(resolve))
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepStrictEqual(net.violations, [])
    })

    afterEach(function() {
        if (fake) {
            fake.restore()
            fake = null
        }
    })

    //out, 每案各自之輸出檔
    const out = () => path.join(fd, `o${++nOut}.mp4`)

    //rejection, 取得reject之值(未reject即失敗)
    const rejection = async (pm) => {
        try {
            await pm
        }
        catch (err) {
            return err
        }
        assert.fail('expected rejection, resolved')
    }

    //noLeak, reject值之全部可讀內容(含不可列舉屬性與cause鏈)不含任一秘密
    const noLeak = (err, secrets) => {
        const s = util.inspect(err, { depth: 8, showHidden: true })
        for (const x of secrets) {
            assert.ok(!s.includes(x), `leak: ${x} in ${s}`)
        }
    }

    //deny, 以非2xx回應並把文字置於原因字串
    const deny = (res, status, text) => {
        res.writeHead(status, `denied ${text}`)
        res.end()
    }

    //routeVideo, 頁面回指向sd之假頁面; 影片主機之請求交給onVideo
    const routeVideo = (sd, onVideo) => (host, p, req, res) => {
        if (host === HOST_VIDEO) {
            onVideo(req, res)
        }
        else {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
            res.end(genPage({ sd }))
        }
    }

    describe('真實路徑: 伺服器回顯與內建fetch之錯誤', function() {
        it('頁面非2xx: 頁面網址之參數值遮為***, 仍為Error', async function() {
            route = (host, p, req, res) => deny(res, 404, req.url)
            const err = await rejection(WDwloadReel(`${PAGE}?oh=PAGESIG123`, out()))
            assert.ok(err instanceof Error)
            assert.strictEqual(err.message, 'HTTP 404 denied /www.facebook.com/reel/1?oh=***')
            noLeak(err, ['PAGESIG123'])
        })

        it('轉址途中之網址: 下一跳之參數值遮為***', async function() {
            route = (host, p, req, res) => {
                if (p === '/reel/1') {
                    res.writeHead(302, { location: 'https://www.facebook.com/reel/2?oe=HOPSIG456' })
                    res.end()
                }
                else {
                    deny(res, 403, req.url)
                }
            }
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err.message, 'HTTP 403 denied /www.facebook.com/reel/2?oe=***')
            noLeak(err, ['HOPSIG456'])
        })

        it('影片非2xx: 影片網址之全部參數值遮為***', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?oh=VIDSIG789&oe=END0`, (req, res) => deny(res, 403, req.url))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, `HTTP 403 denied /${HOST_VIDEO}/v.mp4?oh=***&oe=***`)
        })

        it('回顯解碼形、+換空白、無=之查詢段者皆遮; true不遮', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?a=ab+cd+ef&t=a%3Db%3Dc&bare9999&f=true`, (req, res) => deny(res, 403, 'ab cd ef | a=b=c | bare9999 | true'))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, 'HTTP 403 denied *** | *** | *** | true')
        })

        it('片段(#)不屬查詢值: 參數值照遮', async function() {
            route = (host, p, req, res) => deny(res, 404, req.url)
            const err = await rejection(WDwloadReel(`${PAGE}?oh=FRAGSIG44#part`, out()))
            assert.strictEqual(err.message, 'HTTP 404 denied /www.facebook.com/reel/1?oh=***')
        })

        it('整段即值(首段、無=)亦遮', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?BARETOKEN55`, (req, res) => deny(res, 403, req.url))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, `HTTP 403 denied /${HOST_VIDEO}/v.mp4?***`)
        })

        it('任意參數名稱(含中文名、非憑證字樣)之值皆遮', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?x1=ARBITRARY01&名=ARBITRARY02&page=ARBITRARY03`, (req, res) => deny(res, 403, 'ARBITRARY01 ARBITRARY02 ARBITRARY03'))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, 'HTTP 403 denied *** *** ***')
        })

        it('值為true、false、null者不遮(否則訊息中之同字一併被取代)', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?a=true&b=false&c=NULL&d=abcdXYZ1`, (req, res) => deny(res, 403, 'true false NULL abcdXYZ1'))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, 'HTTP 403 denied true false NULL ***')
        })

        //片段前之尾端空白: 實際送出者為%20, 回顯端再編碼(%2520)者亦整段遮, 不留尾段
        it('解析後實際送出之字面再經編碼回顯者亦遮', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?oh=TAILSIG9 #part`, (req, res) => deny(res, 403, encodeURIComponent(req.url.split('?')[1])))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, 'HTTP 403 denied oh%3D***')
        })

        it('片段內之?不屬查詢: 其後之文字原樣', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4#frag?oh=NOTQUERY88`, (req, res) => deny(res, 403, 'NOTQUERY88'))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, 'HTTP 403 denied NOTQUERY88')
        })

        it('無查詢參數之網址: 回顯之網址原樣(秘密只有查詢值與cookie)', async function() {
            route = (host, p, req, res) => deny(res, 404, req.url)
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err.message, 'HTTP 404 denied /www.facebook.com/reel/1')
        })

        it('回顯解析後之編碼形(非ASCII與保留字混合)亦遮', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?oh=sig é/x`, (req, res) => deny(res, 403, req.url))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, `HTTP 403 denied /${HOST_VIDEO}/v.mp4?oh=***`)
        })

        //不是http(s)網址者不採用(R-PARSE-01): 固定訊息, 不向影片主機發請求
        for (const sd of ['/v.mp4?oh=RELSIG000', '?oh=RELQUERY77', '/v.mp4']) {
            it(`影片網址為相對網址(${sd.split('=')[0]}): 固定訊息, 不帶網址`, async function() {
                let n = 0
                route = routeVideo(sd, () => n++)
                assert.strictEqual(await rejection(WDwloadReel(PAGE, out())), 'no video url found in page')
                assert.strictEqual(n, 0)
            })
        }

        it('值含+與保留字(base64形)之原樣回顯: 遮', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?oh=ab+c/d=ef`, (req, res) => deny(res, 403, req.url))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.strictEqual(err, `HTTP 403 denied /${HOST_VIDEO}/v.mp4?oh=***`)
        })

        it('影片網址帶帳密(內建fetch之訊息帶整個網址): 參數值與帳密皆不出現', async function() {
            route = routeVideo(`https://u:PASSW0RD@${HOST_VIDEO}/v.mp4?oh=CREDSIG11`, () => {})
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.ok(err.startsWith('fetch mp4 fail: '))
            noLeak(err, ['CREDSIG11', 'PASSW0RD'])
        })

        it('伺服器回顯cookie整串與單一值: 皆遮', async function() {
            route = (host, p, req, res) => deny(res, 401, `${req.headers.cookie} | fake-session-value`)
            const err = await rejection(WDwloadReel(PAGE, out(), { cookie: COOKIE }))
            assert.strictEqual(err.message, 'HTTP 401 denied *** | ***')
            noLeak(err, ['fake-session-value'])
        })

        //查詢參數值之true、false、null不遮(見上), cookie之值沒有此例外
        it('cookie之值為true、null者亦遮', async function() {
            route = (host, p, req, res) => deny(res, 401, 'true null ok')
            const err = await rejection(WDwloadReel(PAGE, out(), { cookie: 'a=true; b=null' }))
            assert.strictEqual(err.message, 'HTTP 401 denied *** *** ok')
        })

        it('伺服器回顯去引號之cookie值: 遮', async function() {
            route = (host, p, req, res) => deny(res, 401, 'quoted-fake-value')
            const err = await rejection(WDwloadReel(PAGE, out(), { cookie: 'c_user=0; fr="quoted-fake-value"' }))
            assert.strictEqual(err.message, 'HTTP 401 denied ***')
        })

        it('影片串流中途斷線: 仍以原錯誤reject, 不含參數值, 不寫檔', async function() {
            route = routeVideo(`https://${HOST_VIDEO}/v.mp4?oh=CUTSIG222`, (req, res) => {
                res.writeHead(200, { 'content-length': mp4.length * 10 })
                res.write(mp4, () => res.destroy())
            })
            const fp = out()
            const err = await rejection(WDwloadReel(PAGE, fp))
            assert.ok(err instanceof TypeError)
            assert.strictEqual(err.message, 'terminated')
            noLeak(err, ['CUTSIG222'])
            assert.strictEqual(fs.existsSync(fp), false)
        })
    })

    describe('替身: 各外來值出口之遮蔽', function() {
        const URL_SIGNED = `https://${HOST_VIDEO}/v.mp4?oh=STUBSIG333`
        const URL_PAGE_SIGNED = `${PAGE}?oh=STUBSIG333`

        //failStream, 讀取即以err失敗之回應本體
        const failStream = (err) => new ReadableStream({
            pull() {
                throw err
            },
        })

        it('頁面fetch拋出帶網址之錯誤: 同類別之遮蔽副本', async function() {
            fake = installFakeFetch((u) => {
                throw new TypeError(`cannot reach ${u}`)
            })
            const err = await rejection(WDwloadReel(URL_PAGE_SIGNED, out()))
            assert.ok(err instanceof TypeError)
            assert.strictEqual(err.message, `cannot reach ${PAGE}?oh=***`)
            noLeak(err, ['STUBSIG333'])
        })

        it('頁面回應讀取(res.text)失敗: 遮蔽', async function() {
            fake = installFakeFetch((u) => new Response(failStream(new TypeError(`read failed ${u}`)), { status: 200 }))
            const err = await rejection(WDwloadReel(URL_PAGE_SIGNED, out()))
            assert.strictEqual(err.message, `read failed ${PAGE}?oh=***`)
            noLeak(err, ['STUBSIG333'])
        })

        //取消失敗不影響結果(R-BODY-01), 其錯誤不交出
        it('轉址回應之本體cancel失敗: 不交出其錯誤, 照常跟隨', async function() {
            const body = new ReadableStream({
                cancel() {
                    return Promise.reject(new Error(`cancel failed ${URL_PAGE_SIGNED}`))
                },
            })
            fake = installFakeFetch((u) => (u === URL_PAGE_SIGNED ? new Response(body, { status: 302, headers: { location: PAGE } }) : new Response(null, { status: 404, statusText: 'none' })))
            const err = await rejection(WDwloadReel(URL_PAGE_SIGNED, out()))
            assert.strictEqual(err.message, 'HTTP 404 none')
            assert.deepStrictEqual(fake.calls.map((c) => c.url), [URL_PAGE_SIGNED, PAGE])
            noLeak(err, ['STUBSIG333'])
        })

        it('影片串流讀取失敗: 遮蔽', async function() {
            fake = installFakeFetch((u) => (u === URL_SIGNED ? new Response(failStream(new TypeError(`socket closed ${u}`)), { status: 200 }) : respondHtml(genPage({ sd: URL_SIGNED }))))
            const err = await rejection(WDwloadReel(PAGE, out()))
            assert.ok(err instanceof TypeError)
            assert.strictEqual(err.message, `socket closed https://${HOST_VIDEO}/v.mp4?oh=***`)
            noLeak(err, ['STUBSIG333'])
        })

        it('無可遮且不持有共用連線資源者: reject值為原物件(身分不變)', async function() {
            const e = new Error('boom')
            fake = installFakeFetch(() => {
                throw e
            })
            const err = await rejection(WDwloadReel(URL_PAGE_SIGNED, out()))
            assert.strictEqual(err, e)
        })

        it('持有http.Agent等共用連線資源者: 回副本, 該資源呈[Object], 其餘欄位照舊', async function() {
            const e = Object.assign(new Error('boom'), { agent: new http.Agent(), keep: 'kept' })
            fake = installFakeFetch(() => {
                throw e
            })
            const err = await rejection(WDwloadReel(URL_PAGE_SIGNED, out()))
            assert.notStrictEqual(err, e)
            assert.ok(err instanceof Error)
            assert.strictEqual(err.message, 'boom')
            assert.strictEqual(err.agent, '[Object]')
            assert.strictEqual(err.keep, 'kept')
        })
    })

})
