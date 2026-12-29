//取消下載(帳本R-ABORT-01): opt.signal中止時以signal.reason拒絕、釋放連線、不寫檔, 且不在signal上留監聽
//本機HTTP伺服器與Node內建fetch(替身只改寫目標位址), 以伺服器端之事件(收到請求、連線關閉)同步, 不以等待時間同步
import assert from 'assert/strict'
import fs from 'fs'
import http from 'http'
import path from 'path'
import { getEventListeners } from 'events'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, respondMp4, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'
const MSG_BAD = 'invalid opt.signal: must be an AbortSignal'


describe('api signal', function() {
    let fd
    let net
    let srv
    let fetchOriginal
    let mp4
    let route
    let nReq = 0
    let nOut = 0

    before(async function() {
        fd = tmpDir('api-signal')
        net = installNetGuard()
        mp4 = genMp4(4096)

        //伺服器: 路徑為/<原主機>/<原路徑>, 依當案之route回應
        srv = http.createServer((req, res) => {
            nReq += 1
            let m = /^\/([^/]+)(\/.*)$/.exec(req.url)
            route(m[1], m[2], res)
        })
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        let base = `http://127.0.0.1:${srv.address().port}`

        //fetch替身只改寫位址, 其餘(含signal)原樣交給內建fetch
        fetchOriginal = globalThis.fetch
        globalThis.fetch = (u, init) => {
            let x = new URL(String(u))
            return fetchOriginal(`${base}/${x.host}${x.pathname}${x.search}`, init)
        }
    })

    after(async function() {
        globalThis.fetch = fetchOriginal
        srv.closeAllConnections()
        await new Promise((resolve) => srv.close(resolve))
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepEqual(net.violations, [])
    })

    beforeEach(function() {
        nReq = 0
        route = okRoute
    })

    //settle, 落定值
    let settle = (pm) => pm.then((v) => ({ ok: true, v }), (err) => ({ ok: false, err }))

    //listeners, signal上尚未移除之中止監聽數
    let listeners = (signal) => getEventListeners(signal, 'abort').length

    //gate, 由測試端開啟之閘門
    let gate = () => {
        let open
        let pm = new Promise((resolve) => {
            open = resolve
        })
        return { pm, open }
    }

    let sendPage = (res) => res.writeHead(200, { 'content-type': 'text/html' }).end(genPage())
    let sendVideo = (res) => res.writeHead(200, { 'content-length': String(mp4.length) }).end(mp4)
    let isPage = (host) => host === 'www.facebook.com'
    let okRoute = (host, p, res) => (isPage(host) ? sendPage(res) : sendVideo(res))

    //newOld, 各案自己之資料夾與其內既有之輸出檔(內容為OLD)
    let newOld = () => {
        let dir = path.join(fd, `d${++nOut}`)
        fs.mkdirSync(dir, { recursive: true })
        let fp = path.join(dir, 'a.mp4')
        fs.writeFileSync(fp, 'OLD')
        return { dir, fp }
    }

    //各時點: 伺服器於該處停住並開啟reached, 連線關閉時開啟closed
    let hold = (res, reached, closed) => {
        res.on('close', closed.open)
        reached.open()
    }
    let stages = [
        ['等頁面回應', (reached, closed) => (host, p, res) => hold(res, reached, closed), 1],
        ['轉址後等頁面回應', (reached, closed) => (host, p, res) => {
            if (p === '/reel/1') {
                res.writeHead(302, { location: 'https://www.facebook.com/reel/2' }).end()
                return
            }
            hold(res, reached, closed)
        }, 2],
        ['收頁面內容', (reached, closed) => (host, p, res) => {
            res.writeHead(200, { 'content-type': 'text/html' })
            res.write(genPage().slice(0, 40), () => hold(res, reached, closed))
        }, 1],
        ['等影片回應', (reached, closed) => (host, p, res) => (isPage(host) ? sendPage(res) : hold(res, reached, closed)), 2],
        ['收影片之檔首', (reached, closed) => (host, p, res) => {
            if (isPage(host)) {
                sendPage(res)
                return
            }
            res.writeHead(200, { 'content-length': String(mp4.length) })
            res.write(mp4.subarray(0, 100), () => hold(res, reached, closed))
        }, 2],
    ]
    for (let [name, mk, num] of stages) {
        for (let [kind, reason] of [['未給reason', undefined], ['給Error', new Error('stop by the user')], ['給字串', 'stop by the user']]) {
            it(`${name}時中止(${kind}): 以signal.reason之原值拒絕, 連線關閉, 既有之檔不變, 不留監聽`, async function() {
                let reached = gate()
                let closed = gate()
                route = mk(reached, closed)
                let { dir, fp } = newOld()
                let calls = []
                let ac = new AbortController()
                let pm = settle(WDwloadReel(PAGE, fp, { signal: ac.signal, funProg: (...a) => calls.push(a) }))
                await reached.pm
                if (reason === undefined) {
                    ac.abort()
                }
                else {
                    ac.abort(reason)
                }
                let r = await pm
                assert.ok(r.ok === false && r.err === ac.signal.reason, String(r.err))
                if (reason === undefined) {
                    assert.equal(r.err.name, 'AbortError')
                }
                await closed.pm //伺服器端見到連線關閉; 未關閉者本案逾時
                assert.equal(nReq, num)
                assert.deepEqual(calls, [])
                assert.deepEqual(fs.readdirSync(dir), ['a.mp4']) //無暫存檔
                assert.equal(fs.readFileSync(fp, 'utf8'), 'OLD')
                assert.equal(listeners(ac.signal), 0)
            })
        }
    }

    it('呼叫時已中止: 以signal.reason拒絕, 無任何請求, 不建立資料夾', async function() {
        let ac = new AbortController()
        ac.abort()
        let dir = path.join(fd, 'never')
        let r = await settle(WDwloadReel(PAGE, path.join(dir, 'a.mp4'), { signal: ac.signal }))
        assert.ok(r.ok === false && r.err === ac.signal.reason)
        assert.equal(nReq, 0)
        assert.equal(fs.existsSync(dir), false)
        assert.equal(listeners(ac.signal), 0)
    })

    it('於funProg內中止(下載中): 其後不再回報, 不寫檔, 連線關閉', async function() {
        let closed = gate()
        route = (host, p, res) => {
            if (isPage(host)) {
                sendPage(res)
                return
            }
            res.on('close', closed.open)
            res.writeHead(200, { 'content-length': String(mp4.length) })
            res.write(mp4.subarray(0, 1000))
        }
        let { dir, fp } = newOld()
        let ac = new AbortController()
        let calls = []
        let r = await settle(WDwloadReel(PAGE, fp, {
            signal: ac.signal,
            funProg: (...a) => {
                calls.push(a)
                ac.abort()
            },
        }))
        assert.ok(r.ok === false && r.err === ac.signal.reason)
        await closed.pm
        assert.equal(calls.length, 1)
        assert.deepEqual(fs.readdirSync(dir), ['a.mp4'])
        assert.equal(fs.readFileSync(fp, 'utf8'), 'OLD')
    })

    //內建fetch: 中止使串流出錯; 替身: 內容已全數到達而串流已結束, 中止不使其出錯(真實連線無法確定造出此時序)
    for (let kind of ['內建fetch', '串流已結束之替身']) {
        it(`全部內容已到而於最後一次中段回報內中止(${kind}): 仍取消, 不寫檔, 無100之回報`, async function() {
            let { fp } = newOld()
            let ac = new AbortController()
            let calls = []
            let fake = kind === '內建fetch' ? null : installFakeFetch((u) => (u === URL_VIDEO ? respondMp4(mp4) : respondHtml(genPage())))
            let r = null
            try {
                r = await settle(WDwloadReel(PAGE, fp, {
                    signal: ac.signal,
                    funProg: (prog, nn, na) => {
                        calls.push([prog, nn, na])
                        if (nn === na) {
                            ac.abort()
                        }
                    },
                }))
            }
            finally {
                fake?.restore()
            }
            assert.ok(r.ok === false && r.err === ac.signal.reason, String(r.err ?? r.v))
            assert.deepEqual(calls[calls.length - 1], [99, mp4.length, mp4.length])
            assert.equal(fs.readFileSync(fp, 'utf8'), 'OLD')
            assert.equal(listeners(ac.signal), 0)
        })
    }

    it('寫入成功後之回報(100)內才中止: 結果不變', async function() {
        let { fp } = newOld()
        let ac = new AbortController()
        let r = await settle(WDwloadReel(PAGE, fp, {
            signal: ac.signal,
            funProg: (prog) => {
                if (prog === 100) {
                    ac.abort()
                }
            },
        }))
        assert.deepEqual(r, { ok: true, v: 'ok' })
        assert.ok(ac.signal.aborted)
        assert.ok(fs.readFileSync(fp).equals(mp4))
    })

    it('多次下載共用同一signal: 成功與他因失敗皆不留監聽, 失敗值為其原因; 一次中止即取消全部進行中者', async function() {
        let ac = new AbortController()
        let done = newOld()
        assert.deepEqual(await settle(WDwloadReel(PAGE, done.fp, { signal: ac.signal })), { ok: true, v: 'ok' })
        assert.equal(listeners(ac.signal), 0)

        route = (host, p, res) => (isPage(host) ? sendPage(res) : res.writeHead(410, 'gone').end())
        assert.deepEqual(await settle(WDwloadReel(PAGE, newOld().fp, { signal: ac.signal })), { ok: false, err: 'HTTP 410 gone' })
        assert.equal(listeners(ac.signal), 0)

        let gs = [gate(), gate()]
        let n = 0
        route = (host, p, res) => (isPage(host) ? sendPage(res) : gs[n++].open())
        let fps = [newOld().fp, newOld().fp]
        let pms = fps.map((fp) => settle(WDwloadReel(PAGE, fp, { signal: ac.signal })))
        await Promise.all(gs.map((g) => g.pm))
        assert.equal(listeners(ac.signal), 2) //各下載恰1個
        ac.abort()
        for (let r of await Promise.all(pms)) {
            assert.ok(r.ok === false && r.err === ac.signal.reason)
        }
        assert.deepEqual(fps.map((fp) => fs.readFileSync(fp, 'utf8')), ['OLD', 'OLD'])
        assert.ok(fs.readFileSync(done.fp).equals(mp4))
        assert.equal(listeners(ac.signal), 0)
    })

    it('給了而非AbortSignal、或讀取即拋錯者: 於任何請求之前以固定訊息拒絕', async function() {
        for (let v of [true, 1, 'abort', {}, { aborted: false }, new AbortController(), () => {}]) {
            let r = await settle(WDwloadReel(PAGE, newOld().fp, { signal: v }))
            assert.deepEqual(r, { ok: false, err: MSG_BAD })
        }
        let opt = Object.defineProperty({}, 'signal', {
            enumerable: true,
            get() {
                throw new Error('secret')
            },
        })
        assert.deepEqual(await settle(WDwloadReel(PAGE, newOld().fp, opt)), { ok: false, err: MSG_BAD })
        assert.equal(nReq, 0)
    })

    it('未給(undefined、null)者照常下載', async function() {
        for (let v of [undefined, null]) {
            let { fp } = newOld()
            assert.deepEqual(await settle(WDwloadReel(PAGE, fp, { signal: v })), { ok: true, v: 'ok' })
            assert.ok(fs.readFileSync(fp).equals(mp4))
        }
    })
})
