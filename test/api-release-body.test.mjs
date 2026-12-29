//放棄之回應本體須取消以釋放連線(帳本R-BODY-01): 替身驗各站點之取消與取消失敗, 本機伺服器驗連線確實關閉
import assert from 'assert/strict'
import fs from 'fs'
import http from 'http'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, respondMp4, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'
const NEXT = 'https://www.facebook.com/reel/2'


describe('api release body', function() {
    let fd
    let net
    let mp4
    let nOut = 0

    before(function() {
        fd = tmpDir('api-release-body')
        net = installNetGuard()
        mp4 = genMp4(512)
    })

    after(function() {
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepEqual(net.violations, [])
    })

    //run, 下載一次, 收集未處理之拒絕(mocha不把其判為失敗, 須自行收集)
    const run = async () => {
        const unhandled = []
        const onUnhandled = (err) => unhandled.push(err)
        process.on('unhandledRejection', onUnhandled)
        try {
            const r = await WDwloadReel(PAGE, path.join(fd, `o${++nOut}.mp4`)).then((v) => v, (err) => (err instanceof Error ? err.message : err))
            await new Promise((resolve) => setImmediate(resolve))
            await new Promise((resolve) => setImmediate(resolve))
            return { r, unhandled }
        }
        finally {
            process.off('unhandledRejection', onUnhandled)
        }
    }

    //genBody, 送出1塊後不結束之本體, 記錄被取消之次數; bFail為true者取消本身以拒絕收場
    const genBody = (st, bFail) => new ReadableStream({
        start(c) {
            c.enqueue(Buffer.from('denied'))
        },
        cancel() {
            st.n++
            if (bFail) {
                return Promise.reject(new Error('cancel failed'))
            }
        },
    })

    //各站點: [名稱, 回應(st, bFail) => 假fetch之handler, 結果]
    const sites = [
        ['頁面非2xx', (st, f) => () => new Response(genBody(st, f), { status: 403, statusText: 'no' }), 'HTTP 403 no'],
        ['頁面3xx而無Location', (st, f) => () => new Response(genBody(st, f), { status: 302, statusText: 'no' }), 'HTTP 302 no'],
        ['影片非2xx', (st, f) => (u) => (u === URL_VIDEO ? new Response(genBody(st, f), { status: 410, statusText: 'no' }) : respondHtml(genPage())), 'HTTP 410 no'],
        ['跟隨之轉址', (st, f) => (u) => {
            if (u === PAGE) {
                return new Response(genBody(st, f), { status: 302, headers: { location: NEXT } })
            }
            return u === URL_VIDEO ? respondMp4(mp4) : respondHtml(genPage())
        }, 'ok'],
        ['目標不合之轉址', (st, f) => () => new Response(genBody(st, f), { status: 302, headers: { location: 'https://evil.example/' } }), 'redirect target is not a https url of facebook.com or fb.watch'],
        ['影片內容不是mp4', (st, f) => (u) => (u === URL_VIDEO
            ? new Response(new ReadableStream({
                start(c) {
                    c.enqueue(Buffer.alloc(300, 'x'))
                },
                cancel() {
                    st.n++
                    return f ? Promise.reject(new Error('cancel failed')) : undefined
                },
            }), { status: 200 })
            : respondHtml(genPage())), `downloaded but not valid mp4 (first 16 bytes: ${'78'.repeat(16)})`],
    ]
    for (const [name, handler, expected] of sites) {
        for (const bFail of [false, true]) {
            it(`${name}: 本體取消一次${bFail ? '; 取消本身失敗者結果不變, 無未處理之拒絕' : ''}`, async function() {
                const st = { n: 0 }
                const fake = installFakeFetch(handler(st, bFail))
                try {
                    const { r, unhandled } = await run()
                    assert.equal(r, expected)
                    assert.equal(st.n, 1)
                    assert.deepEqual(unhandled, [])
                }
                finally {
                    fake.restore()
                }
            })
        }
    }

    it('沒有本體之失敗回應: 照常以狀態失敗', async function() {
        const fake = installFakeFetch(() => new Response(null, { status: 404, statusText: 'none' }))
        try {
            assert.equal((await run()).r, 'HTTP 404 none')
        }
        finally {
            fake.restore()
        }
    })

    //原生串流於讀取失敗時已自行結束; 以只給reader介面之本體驗讀取失敗亦取消
    it('影片讀取中途失敗: 取消其reader', async function() {
        const st = { n: 0 }
        const body = {
            getReader: () => ({
                read: () => Promise.reject(new Error('read failed')),
                cancel: () => {
                    st.n++
                    return Promise.resolve()
                },
            }),
        }
        const fake = installFakeFetch((u) => (u === URL_VIDEO ? { ok: true, status: 200, headers: new Headers(), body } : respondHtml(genPage())))
        try {
            assert.equal((await run()).r, 'read failed')
            assert.equal(st.n, 1)
        }
        finally {
            fake.restore()
        }
    })

    //真連線: 伺服器送出部分內容而不結束; 連線之關閉以伺服器端之事件確認, 不以等待毫秒確認
    it('本機伺服器: 各次失敗回應之連線皆由本套件關閉', async function() {
        const N = 5
        let opened = 0
        let closed = 0
        let allClosed
        const done = new Promise((resolve) => {
            allClosed = resolve
        })
        const srv = http.createServer((req, res) => {
            res.writeHead(403)
            res.write('x'.repeat(65536))
        })
        srv.on('connection', (socket) => {
            opened++
            socket.on('error', () => {}) //對方中止時之ECONNRESET
            socket.on('close', () => {
                closed++
                if (closed === N) {
                    allClosed()
                }
            })
        })
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        const original = globalThis.fetch
        globalThis.fetch = (u, init) => original(`http://127.0.0.1:${srv.address().port}/`, init)
        let timer
        try {
            for (let i = 0; i < N; i++) {
                assert.equal((await run()).r, 'HTTP 403 Forbidden')
            }
            await Promise.race([done, new Promise((resolve) => {
                timer = setTimeout(resolve, 10000) //防懸置上限
            })])
            assert.deepEqual({ opened, closed }, { opened: N, closed: N })
        }
        finally {
            clearTimeout(timer)
            globalThis.fetch = original
            srv.closeAllConnections()
            await new Promise((resolve) => srv.close(resolve))
        }
    })

})
