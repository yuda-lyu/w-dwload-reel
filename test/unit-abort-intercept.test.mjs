//使用端之signal已中止而abort事件被較早之監聽器攔下(帳本R-ABORT-01): 本套件之監聽不會被呼叫, 改於每次收到資料後、寫檔前查看; 全程以替身fetch, 不連網
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { getEventListeners } from 'events'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'


describe('unit abort-intercept', function() {
    let fd
    let net
    let nOut = 0
    let mp4 = genMp4(4096)
    let parts = [mp4.subarray(0, 1000), mp4.subarray(1000, 2000), mp4.subarray(2000, 3000), mp4.subarray(3000)]

    before(function() {
        fd = tmpDir('unit-abort-intercept')
        net = installNetGuard()
    })

    after(function() {
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepEqual(net.violations, [])
    })

    //download, 事件被較早之監聽器攔下之signal下載至內容為OLD之既有檔; on之各鍵於該時點呼叫, 參數為abort函數
    //  page: 收到頁面請求時; pageBody: 供應頁面內容時; video: 收到影片請求時; chunk(i): 供應第i塊前(i為塊數時即結束串流前); prog(n): 第n次回報內
    let download = async (on = {}, reason = 'stop by the user') => {
        let dir = path.join(fd, `d${++nOut}`)
        fs.mkdirSync(dir, { recursive: true })
        let fp = path.join(dir, 'a.mp4')
        fs.writeFileSync(fp, 'OLD')

        let ac = new AbortController()
        ac.signal.addEventListener('abort', (e) => e.stopImmediatePropagation())
        let abort = () => ac.abort(reason)

        let st = { sent: 0, cancelled: 0 }
        let videoRes = () => new Response(new ReadableStream({
            pull(c) {
                on.chunk?.(st.sent, abort)
                if (st.sent === parts.length) {
                    c.close()
                    return
                }
                c.enqueue(parts[st.sent])
                st.sent++
            },
            cancel() {
                st.cancelled++
            },
        }, { highWaterMark: 0 }), { status: 200, headers: { 'content-length': String(mp4.length) } })
        let pageRes = () => {
            if (!on.pageBody) {
                return respondHtml(genPage())
            }
            return new Response(new ReadableStream({
                pull(c) {
                    on.pageBody(abort)
                    c.enqueue(Buffer.from(genPage()))
                    c.close()
                },
            }, { highWaterMark: 0 }), { status: 200 })
        }
        let fake = installFakeFetch((u) => {
            if (u !== URL_VIDEO) {
                return on.page?.(abort) ?? pageRes()
            }
            return on.video?.(abort) ?? videoRes()
        })

        let calls = []
        try {
            let r = await WDwloadReel(PAGE, fp, {
                signal: ac.signal,
                funProg: (...a) => {
                    calls.push(a[0])
                    on.prog?.(calls.length, abort)
                },
            }).then((v) => ({ ok: v }), (err) => ({ err }))
            return {
                r,
                signal: ac.signal,
                progs: calls.length,
                nReq: fake.calls.length,
                file: fs.readFileSync(fp),
                names: fs.readdirSync(dir),
                listeners: getEventListeners(ac.signal, 'abort').length,
                ...st,
            }
        }
        finally {
            fake.restore()
        }
    }

    //expectAborted, 以signal.reason之原值拒絕, 既有之檔不變、無暫存檔, 只餘呼叫端自己之監聽
    let expectAborted = (o) => {
        assert.strictEqual(o.signal.aborted, true)
        assert.ok(Object.hasOwn(o.r, 'err'), 'resolved')
        assert.strictEqual(o.r.err, o.signal.reason)
        assert.equal(o.file.toString(), 'OLD')
        assert.deepEqual(o.names, ['a.mp4'])
        assert.equal(o.listeners, 1)
    }

    it('收到頁面回應前中止: 收到後即拒絕, 不發影片請求', async function() {
        let o = await download({ page: (abort) => abort() })
        expectAborted(o)
        assert.equal(o.nReq, 1)
    })

    it('讀取頁面內容中中止: 讀到後即拒絕, 不發影片請求', async function() {
        let o = await download({ pageBody: (abort) => abort() })
        expectAborted(o)
        assert.equal(o.nReq, 1)
    })

    it('收到影片回應前中止: 收到後即拒絕, 無進度回報', async function() {
        let o = await download({ video: (abort) => abort() })
        expectAborted(o)
        assert.equal(o.progs, 0)
    })

    for (let [name, reason] of [['給字串', 'stop by the user'], ['給Error', new Error('stop')], ['未給reason', undefined]]) {
        it(`於第1次進度回報內中止(${name}): 下一塊資料到即拒絕, 其後不再回報, 停止讀取`, async function() {
            let o = await download({ prog: (n, abort) => n === 1 && abort() }, reason)
            expectAborted(o)
            assert.equal(o.progs, 1)
            assert.equal(o.cancelled, 1)
            assert.equal(o.sent, 2)
        })
    }

    for (let i of [1, 3]) {
        it(`第${i + 1}塊(共4塊)到達前中止: 收到後即拒絕, 該塊不回報`, async function() {
            let o = await download({ chunk: (n, abort) => n === i && abort() })
            expectAborted(o)
            assert.equal(o.progs, i)
        })
    }

    it('內容已全數到達而於串流結束前中止: 不寫檔, 無100之回報', async function() {
        let o = await download({ chunk: (n, abort) => n === parts.length && abort() })
        expectAborted(o)
        assert.equal(o.progs, parts.length)
    })

    //已中止而其後之操作失敗者, 同樣以reason拒絕
    let failFetch = (abort) => {
        abort()
        throw new TypeError('fetch failed')
    }
    let res500 = (abort) => {
        abort()
        return new Response(null, { status: 500 })
    }
    let failRead = (n, abort) => {
        if (n === 1) {
            abort()
            throw new TypeError('terminated')
        }
    }
    for (let [name, on] of [
        ['頁面請求失敗', { page: failFetch }],
        ['影片請求失敗', { video: failFetch }],
        ['影片回應500', { video: res500 }],
        ['讀取影片失敗', { chunk: failRead }],
    ]) {
        it(`中止後${name}: 以signal.reason拒絕`, async function() {
            expectAborted(await download(on))
        })
    }

    it('有攔下事件之監聽而未中止: 照常下載', async function() {
        let o = await download()
        assert.deepEqual(o.r, { ok: 'ok' })
        assert.ok(o.file.equals(mp4))
        assert.equal(o.progs, parts.length + 1)
        assert.equal(o.listeners, 1)
    })

})
