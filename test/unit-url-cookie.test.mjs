//url收嚴、opt.cookie、cookie只送Facebook網域(帳本R-URL-01、R-COOKIE-01、R-COOKIE-02、R-REDIRECT-01); 全程以替身fetch, 不連網
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import {
    OPT_COOKIE,
    URL_VIDEO,
    genPage,
    genMp4,
    installFakeFetch,
    respondHtml,
    respondMp4,
    respondRedirect,
    tmpDir
} from './tools/fixtures.mjs'


const MSG_URL = 'invalid url: must be a https url of facebook.com or fb.watch'
const MSG_COOKIE = 'invalid opt.cookie: must be a non-empty string of printable ASCII characters'
const MSG_OPT = 'invalid opt: must be a readable object'
const MSG_REDIRECT = 'redirect target is not a https url of facebook.com or fb.watch'

const PAGE = 'https://www.facebook.com/reel/1'


describe('unit url/cookie', function() {
    let fd
    let net
    let fake
    let mp4

    before(function() {
        fd = tmpDir('unit-url-cookie')
        net = installNetGuard()
        mp4 = genMp4()
    })

    after(function() {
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

    //okHandler, 頁面回假頁面、影片網址回假mp4
    const okHandler = (u) => (u === URL_VIDEO ? respondMp4(mp4) : respondHtml(genPage()))

    //outFile, 每案各自之輸出檔
    let nOut = 0
    const outFile = () => path.join(fd, `out-${++nOut}.mp4`)

    //rejection, 取得reject之值(未reject即失敗)
    const rejection = async (pm) => {
        let r
        try {
            await pm
        }
        catch (err) {
            return err
        }
        r = 'resolved'
        assert.fail(`expected rejection, ${r}`)
    }

    describe('url收嚴: 給了而無效即拒, 先於任何請求', function() {
        const bad = [
            ['undefined', undefined],
            ['null', null],
            ['數字', 123],
            ['物件', {}],
            ['空字串', ''],
            ['包裝字串', new String(PAGE)], // eslint-disable-line no-new-wrappers
            ['非網址', 'not a url'],
            ['http', 'http://www.facebook.com/reel/1'],
            ['ftp', 'ftp://facebook.com/x'],
            ['file', 'file:///etc/passwd'],
            ['javascript', 'javascript:alert(1)'],
            ['他網域', 'https://evil.example/reel/1'],
            ['後綴偽裝', 'https://facebook.com.evil.example/x'],
            ['前綴偽裝', 'https://evilfacebook.com/x'],
            ['IP', 'https://127.0.0.1/x'],
            ['尾點', 'https://www.facebook.com./x'],
            ['帶帳號', 'https://user@www.facebook.com/x'],
            ['帶帳密', 'https://user:pw@www.facebook.com/x'],
            ['只帶密碼', 'https://:pw@www.facebook.com/x'],
            ['userinfo偽裝', 'https://www.facebook.com@evil.example/x'],
            ['反斜線偽裝', 'https://evil.example\\@www.facebook.com/x'],
            ['查詢字串偽裝', 'https://evil.example/x?u=https://www.facebook.com/'],
        ]
        for (const [name, url] of bad) {
            it(`拒收: ${name}`, async function() {
                fake = installFakeFetch(okHandler)
                const err = await rejection(WDwloadReel(url, outFile(), { cookie: OPT_COOKIE }))
                assert.strictEqual(err, MSG_URL)
                assert.strictEqual(fake.calls.length, 0)
            })
        }

        const good = [
            ['www', 'https://www.facebook.com/reel/1', 'https://www.facebook.com/reel/1'],
            ['apex', 'https://facebook.com/reel/1', 'https://facebook.com/reel/1'],
            ['行動版', 'https://m.facebook.com/reel/1', 'https://m.facebook.com/reel/1'],
            ['fb.watch', 'https://fb.watch/abc/', 'https://fb.watch/abc/'],
            ['大寫主機(請求用正規化後之值)', 'https://WWW.FACEBOOK.COM/reel/1', 'https://www.facebook.com/reel/1'],
        ]
        for (const [name, url, expected] of good) {
            it(`放行: ${name}`, async function() {
                fake = installFakeFetch(okHandler)
                assert.strictEqual(await WDwloadReel(url, outFile()), 'ok')
                assert.strictEqual(fake.calls[0].url, expected)
            })
        }
    })

    describe('opt.cookie: 安全相關鍵, 給了而無效即拒, 先於任何請求', function() {
        const bad = [
            ['空字串', ''],
            ['全空白', '   '],
            ['數字', 123],
            ['布林', true],
            ['物件', {}],
            ['陣列', ['a=1']],
            ['包裝字串', new String('a=1')], // eslint-disable-line no-new-wrappers
            ['CRLF', 'a=1\r\nx-injected: y'],
            ['LF', 'a=1\n'],
            ['NUL', 'a=1\u0000'],
            ['tab', 'a=1;\tb=2'],
            ['非ASCII', 'a=中'],
            ['DEL', 'a=1\u007f'],
        ]
        for (const [name, cookie] of bad) {
            it(`拒收: ${name}`, async function() {
                fake = installFakeFetch(okHandler)
                const err = await rejection(WDwloadReel(PAGE, outFile(), { cookie }))
                //訊息為固定詞彙, 不帶傳入之值
                assert.strictEqual(err, MSG_COOKIE)
                assert.strictEqual(fake.calls.length, 0)
            })
        }

        it('拒收: 取值即拋錯之cookie', async function() {
            fake = installFakeFetch(okHandler)
            const opt = {
                get cookie() {
                    throw new Error('boom')
                },
            }
            const err = await rejection(WDwloadReel(PAGE, outFile(), opt))
            assert.strictEqual(err, MSG_COOKIE)
            assert.strictEqual(fake.calls.length, 0)
        })

        const badOpt = [['數字', 5], ['字串', 'x'], ['陣列', []], ['Map', new Map()]]
        for (const [name, opt] of badOpt) {
            it(`opt非一般物件即拒: ${name}`, async function() {
                fake = installFakeFetch(okHandler)
                const err = await rejection(WDwloadReel(PAGE, outFile(), opt))
                assert.strictEqual(err, MSG_OPT)
                assert.strictEqual(fake.calls.length, 0)
            })
        }

        const unset = [['省略opt', undefined], ['opt=null', null], ['opt={}', {}], ['cookie=null', { cookie: null }], ['cookie=undefined', { cookie: undefined }]]
        for (const [name, opt] of unset) {
            it(`未給: ${name}, 任何請求皆不帶cookie`, async function() {
                fake = installFakeFetch(okHandler)
                assert.strictEqual(await WDwloadReel(PAGE, outFile(), opt), 'ok')
                assert.ok(fake.calls.length >= 2)
                assert.deepStrictEqual(fake.calls.map((c) => c.cookie), fake.calls.map(() => 'none'))
            })
        }

        it('funProg給了而非函數: 視為未給, 下載照常', async function() {
            fake = installFakeFetch(okHandler)
            assert.strictEqual(await WDwloadReel(PAGE, outFile(), { funProg: 'x' }), 'ok')
        })

        it('funProg: 最後以100回報', async function() {
            fake = installFakeFetch(okHandler)
            const got = []
            await WDwloadReel(PAGE, outFile(), { funProg: (p) => got.push(p) })
            assert.strictEqual(got[got.length - 1], 100)
        })
    })

    describe('cookie只送Facebook網域', function() {
        for (const url of ['https://www.facebook.com/reel/1', 'https://facebook.com/reel/1', 'https://m.facebook.com/reel/1']) {
            it(`頁面請求帶呼叫端之cookie: ${url}`, async function() {
                fake = installFakeFetch(okHandler)
                await WDwloadReel(url, outFile(), { cookie: OPT_COOKIE })
                assert.strictEqual(fake.calls[0].cookie, 'opt')
                assert.strictEqual(fake.calls[0].redirect, 'manual')
            })
        }

        it('影片下載請求不帶cookie', async function() {
            fake = installFakeFetch(okHandler)
            await WDwloadReel(PAGE, outFile(), { cookie: OPT_COOKIE })
            assert.strictEqual(fake.calls.length, 2)
            assert.strictEqual(fake.calls[1].url, URL_VIDEO)
            assert.strictEqual(fake.calls[1].cookie, 'none')
        })

        it('影片網址在facebook.com時亦不帶cookie(下載請求本來就不帶標頭)', async function() {
            const video = 'https://video.facebook.com/v.mp4'
            fake = installFakeFetch((u) => (u === video ? respondMp4(mp4) : respondHtml(genPage({ sd: video }))))
            await WDwloadReel(PAGE, outFile(), { cookie: OPT_COOKIE })
            assert.strictEqual(fake.calls[1].url, video)
            assert.strictEqual(fake.calls[1].cookie, 'none')
        })

        it('fb.watch不帶cookie; 轉到www.facebook.com時才帶', async function() {
            fake = installFakeFetch((u) => {
                if (u === 'https://fb.watch/abc/') {
                    return respondRedirect('https://www.facebook.com/reel/1')
                }
                return okHandler(u)
            })
            await WDwloadReel('https://fb.watch/abc/', outFile(), { cookie: OPT_COOKIE })
            assert.deepStrictEqual(fake.calls.map((c) => c.cookie), ['none', 'opt', 'none'])
        })

        it('相對Location依當前網址解析, 同網域繼續帶cookie', async function() {
            fake = installFakeFetch((u) => (u === PAGE ? respondRedirect('/watch/2', 301) : okHandler(u)))
            await WDwloadReel(PAGE, outFile(), { cookie: OPT_COOKIE })
            assert.strictEqual(fake.calls[1].url, 'https://www.facebook.com/watch/2')
            assert.strictEqual(fake.calls[1].cookie, 'opt')
        })

        for (const status of [301, 302, 303, 307, 308]) {
            it(`跟隨狀態碼 ${status}`, async function() {
                fake = installFakeFetch((u) => (u === PAGE ? respondRedirect('https://m.facebook.com/reel/1', status) : okHandler(u)))
                assert.strictEqual(await WDwloadReel(PAGE, outFile()), 'ok')
                assert.strictEqual(fake.calls[1].url, 'https://m.facebook.com/reel/1')
            })
        }

        const badTarget = [
            ['他網域', 'https://evil.example/x'],
            ['降為http', 'http://www.facebook.com/x'],
            ['帶帳密', 'https://u:p@www.facebook.com/x'],
            ['無法解析', 'https://'],
        ]
        for (const [name, location] of badTarget) {
            it(`轉址目標不合即拒, 不向其發請求: ${name}`, async function() {
                fake = installFakeFetch((u) => (u === PAGE ? respondRedirect(location) : okHandler(u)))
                const err = await rejection(WDwloadReel(PAGE, outFile(), { cookie: OPT_COOKIE }))
                assert.strictEqual(err.message, MSG_REDIRECT)
                assert.strictEqual(fake.calls.length, 1)
            })
        }

        it('3xx而無Location: 以HTTP狀態失敗', async function() {
            fake = installFakeFetch(() => respondRedirect(null))
            const err = await rejection(WDwloadReel(PAGE, outFile()))
            assert.ok(/^HTTP 302/.test(err.message))
            assert.strictEqual(fake.calls.length, 1)
        })

        it('轉址超過20次即停', async function() {
            let n = 0
            fake = installFakeFetch(() => respondRedirect(`https://www.facebook.com/r${++n}`))
            const err = await rejection(WDwloadReel(PAGE, outFile()))
            assert.strictEqual(err.message, 'too many redirects')
            assert.strictEqual(fake.calls.length, 21)
        })

        it('轉址恰20次仍可完成', async function() {
            let n = 0
            fake = installFakeFetch((u) => {
                if (u !== URL_VIDEO && n < 20) {
                    return respondRedirect(`https://www.facebook.com/r${++n}`)
                }
                return okHandler(u)
            })
            assert.strictEqual(await WDwloadReel(PAGE, outFile()), 'ok')
            assert.strictEqual(fake.calls.length, 22)
        })
    })

})
