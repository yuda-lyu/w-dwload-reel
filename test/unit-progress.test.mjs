//進度回報(帳本R-PROG-01): funProg不影響下載, 只印第1次失敗; Content-Length之讀法與回報之數值; 全程以替身fetch, 不連網
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import util from 'util'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'
const MSG_PROG = '[w-dwload-reel] opt.funProg threw or rejected: the download is not affected, and only the first failure is reported'


describe('unit progress', function() {
    let fd
    let net
    let nOut = 0

    before(function() {
        fd = tmpDir('unit-progress')
        net = installNetGuard()
    })

    after(function() {
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepEqual(net.violations, [])
    })

    //respondChunks, 依所給之塊逐塊送出之影片回應
    const respondChunks = (chunks, headers) => new Response(new ReadableStream({
        start(c) {
            for (const x of chunks) {
                c.enqueue(x)
            }
            c.close()
        },
    }), { status: 200, headers })

    //run, 下載一次; 收集console.log之各次引數與未處理之拒絕(mocha不把後者判為失敗, 須自行收集)
    const run = async (video, opt, { url = PAGE, sd = URL_VIDEO } = {}) => {
        const fp = path.join(fd, `o${++nOut}.mp4`)
        const logs = []
        const unhandled = []
        const onUnhandled = (err) => unhandled.push(err)
        const original = console.log
        const fake = installFakeFetch((u) => (u === sd ? video() : respondHtml(genPage({ sd }))))
        process.on('unhandledRejection', onUnhandled)
        console.log = (...a) => logs.push(a)
        let r
        try {
            r = await WDwloadReel(url, fp, opt)
            //未處理之拒絕於微任務清空後之下一輪才發出
            await new Promise((resolve) => setImmediate(resolve))
            await new Promise((resolve) => setImmediate(resolve))
        }
        finally {
            console.log = original
            process.off('unhandledRejection', onUnhandled)
            fake.restore()
        }
        return { r, fp, logs, unhandled }
    }

    describe('funProg之失敗不影響下載', function() {
        const mp4 = genMp4(1000)
        const video = () => respondChunks([mp4.subarray(0, 300), mp4.subarray(300, 600), mp4.subarray(600)], { 'content-length': '1000' })

        //每次回報皆失敗: 仍照常呼叫4次(3塊與最後之100), 檔案完整, 只印1次固定訊息與原錯誤
        const failures = [
            ['同步拋錯', (e) => {
                throw e
            }],
            ['回傳被拒之Promise', async (e) => {
                throw e
            }],
        ]
        for (const [name, fail] of failures) {
            it(`${name}: 下載與其後之回報照常, resolve 'ok', 只印第1次之失敗, 無未處理之拒絕`, async function() {
                const got = []
                const { r, fp, logs, unhandled } = await run(video, {
                    funProg: (...a) => {
                        got.push(a[1])
                        return fail(new Error(`boom ${got.length}`))
                    }
                })
                assert.equal(r, 'ok')
                assert.ok(fs.readFileSync(fp).equals(mp4))
                assert.deepEqual(got, [300, 600, 1000, 1000])
                assert.equal(logs.length, 1)
                assert.equal(logs[0][0], MSG_PROG)
                assert.equal(logs[0][1].message, 'boom 1')
                assert.deepEqual(unhandled, [])
            })
        }

        it('只於最後之100拋錯: 檔案已就位, resolve \'ok\'', async function() {
            const { r, fp, logs } = await run(video, {
                funProg: (p) => {
                    if (p === 100) {
                        throw new Error('ui fail')
                    }
                }
            })
            assert.equal(r, 'ok')
            assert.ok(fs.readFileSync(fp).equals(mp4))
            assert.equal(logs.length, 1)
        })

        it('拋出null: 視同失敗, 照樣只印1次', async function() {
            const { r, logs } = await run(video, {
                funProg: () => {
                    throw null // eslint-disable-line no-throw-literal
                }
            })
            assert.equal(r, 'ok')
            assert.equal(logs.length, 1)
        })

        it('未失敗者不印任何訊息', async function() {
            const { r, logs } = await run(video, { funProg: () => {} })
            assert.equal(r, 'ok')
            assert.deepEqual(logs, [])
        })

        //原錯誤可能帶出請求網址: 印出前遮蔽(R-MASK-01)
        it('印出之原錯誤遮去網址之查詢參數值與cookie', async function() {
            const sd = 'https://video.xx.fbcdn.net/v.mp4?oh=PROGSIG111'
            const { logs } = await run(video, {
                cookie: 'xs=fake-session-value',
                funProg: () => {
                    throw new Error(`cannot show ${sd} ${PAGE}?oh=PAGESIG222 fake-session-value`)
                },
            }, { sd, url: `${PAGE}?oh=PAGESIG222` })
            assert.equal(logs.length, 1)
            assert.equal(logs[0][1].message, `cannot show https://video.xx.fbcdn.net/v.mp4?oh=*** ${PAGE}?oh=*** ***`)
            const s = util.inspect(logs, { depth: 8, showHidden: true })
            for (const x of ['PROGSIG111', 'PAGESIG222', 'fake-session-value']) {
                assert.ok(!s.includes(x), x)
            }
        })

        //長度未滿4字元之cookie值與查詢值不取代(README〈網址之憑證〉, 同其他外來錯誤): 否則訊息內之一般文字被遮
        it('印出之原錯誤: 1至3字元之cookie值與查詢值不遮, 4字元者遮', async function() {
            const sd = 'https://video.xx.fbcdn.net/v.mp4?a=2&b=xy&c=ui3&d=sig4'
            const { logs } = await run(video, {
                cookie: 'p=1; q=ab; r=abc; s=wxyz',
                funProg: () => {
                    throw new Error('step 1 of 2: ab, xy, abc, ui3 failed; wxyz sig4')
                },
            }, { sd })
            assert.equal(logs.length, 1)
            assert.equal(logs[0][1].message, 'step 1 of 2: ab, xy, abc, ui3 failed; *** ***')
        })

        it('呼叫時不帶接收者(this為undefined)', async function() {
            let self = 'not called'
            await run(video, {
                funProg: function() {
                    self = this
                }
            })
            assert.equal(self, undefined)
        })
    })

    describe('回報之數值', function() {
        const mp4 = genMp4(1000)

        //events, 以所給之塊與Content-Length下載, 回全部回報
        const events = async (sizes, cl) => {
            const chunks = []
            let i = 0
            for (const n of sizes) {
                chunks.push(mp4.subarray(i, i + n))
                i += n
            }
            assert.equal(i, mp4.length)
            const got = []
            const { r } = await run(() => respondChunks(chunks, cl === null ? {} : { 'content-length': cl }), { funProg: (...a) => got.push(a) })
            assert.equal(r, 'ok')
            return got
        }

        //中段為 已下載/總量x99, 整數百分比變動才回報(第1塊之0%亦報); 第3塊之後仍為49%而不報
        it('有效之Content-Length: 中段為已下載/總量x99, 同一整數百分比只報一次, 末次為(100, 實際, 實際)', async function() {
            const got = await events([5, 495, 1, 499], '1000')
            assert.deepEqual(got.map((x) => [x[0].toFixed(3), x[1], x[2]]), [
                ['0.495', 5, 1000],
                ['49.500', 500, 1000],
                ['99.000', 1000, 1000],
                ['100.000', 1000, 1000],
            ])
        })

        //只收純十進位數字之安全整數, 其餘視為未知
        for (const cl of [null, '0', '-100', '+1000', '1e3', '1e400', '0x3e8', '1000.0', 'Infinity', 'abc', '1000, 1000', '9'.repeat(30)]) {
            it(`Content-Length為${cl === null ? '未提供' : cl}: 視為未知, 只於完成時回報一次實際大小`, async function() {
                assert.deepEqual(await events([500, 500], cl), [[100, 1000, 1000]])
            })
        }

        //小於實際大小: 中段停在99, 末次仍為實際大小
        for (const cl of ['1', '600']) {
            it(`Content-Length(${cl})小於實際大小: 中段不逾99且到99後不再報, 末次為實際大小`, async function() {
                const got = await events([300, 400, 300], cl)
                assert.ok(got.slice(0, -1).every((x) => x[0] <= 99 && x[2] === Number(cl)))
                assert.equal(got.filter((x) => x[0] === 99).length, 1)
                assert.deepEqual(got.at(-1), [100, 1000, 1000])
            })
        }

        it('Content-Length大於實際大小: 末次為實際大小', async function() {
            assert.deepEqual((await events([500, 500], '2000')).at(-1), [100, 1000, 1000])
        })
    })

})
