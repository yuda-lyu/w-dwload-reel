//頁面內影片網址之選取與解碼(帳本R-PARSE-01); 全程以替身fetch, 不連網
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { genMp4, installFakeFetch, respondHtml, respondMp4, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'
const SD = 'https://video.xx.fbcdn.net/sd.mp4'
const HD = 'https://video.xx.fbcdn.net/hd.mp4'
const MSG_NONE = 'no video url found in page'


describe('unit video-url', function() {
    let fd
    let net
    let mp4
    let nOut = 0

    before(function() {
        fd = tmpDir('unit-video-url')
        net = installNetGuard()
        mp4 = genMp4(512)
    })

    after(function() {
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepEqual(net.violations, [])
    })

    //pick, 以所給之頁面內容下載, 回實際請求之影片網址(未請求者為null)與結果
    const pick = async (html) => {
        const fake = installFakeFetch((u) => (u === PAGE ? respondHtml(html) : respondMp4(mp4)))
        try {
            const r = await WDwloadReel(PAGE, path.join(fd, `o${++nOut}.mp4`)).then((v) => v, (err) => err)
            assert.ok(fake.calls.length <= 2)
            return { r, url: fake.calls.length === 2 ? fake.calls[1].url : null }
        }
        finally {
            fake.restore()
        }
    }
    const expectUrl = async (html, url) => assert.deepEqual(await pick(html), { r: 'ok', url })
    const expectNone = async (html) => assert.deepEqual(await pick(html), { r: MSG_NONE, url: null })

    describe('各樣式依序嘗試, 取第一個有效者; HD優先, HD全部無效才用SD', function() {
        const forms = {
            sd1: (u) => `"browser_native_sd_url":"${u}"`,
            sd2: (u) => `"playable_url":"${u}"`,
            sd3: (u) => `sd_src : "${u}"`,
            sd4: (u) => `"src":"${u}"`,
            hd1: (u) => `"browser_native_hd_url":"${u}"`,
            hd2: (u) => `"playable_url_quality_hd":"${u}"`,
            hd3: (u) => `hd_src: "${u}"`,
        }

        for (const k of Object.keys(forms)) {
            it(`單獨出現之樣式可用: ${forms[k]('...')}`, async function() {
                await expectUrl(`<script>${forms[k](SD)}</script>`, SD)
            })
        }

        //無效之欄位值: 空字串、不是http(s)網址、相對網址、跳脫不合法
        const invalid = [['空字串', ''], ['blob網址', 'blob:https://a.example/x'], ['相對網址', '\\/v.mp4'], ['不合法之跳脫', `${SD}\\x2`]]
        for (const [name, bad] of invalid) {
            it(`SD前面之樣式無效(${name}): 續用其後之有效者`, async function() {
                await expectUrl([forms.sd1(bad), forms.sd2(bad), forms.sd3(SD)].join(','), SD)
            })
            it(`HD前面之樣式無效(${name}): 續用其後之有效HD, 不退回SD`, async function() {
                await expectUrl([forms.sd1(SD), forms.hd1(bad), forms.hd2(bad), forms.hd3(HD)].join(','), HD)
            })
            it(`HD全部無效(${name}): 用SD`, async function() {
                await expectUrl([forms.sd1(SD), forms.hd1(bad), forms.hd2(bad), forms.hd3(bad)].join(','), SD)
            })
            it(`全部無效(${name}): 固定訊息, 不發影片請求`, async function() {
                await expectNone([forms.sd1(bad), forms.sd2(bad), forms.hd1(bad)].join(','))
            })
        }

        it('SD無效而HD有效: 用HD', async function() {
            await expectUrl([forms.sd1(''), forms.hd1(HD)].join(','), HD)
        })

        it('依樣式之次序而非頁面內之先後', async function() {
            await expectUrl([forms.sd2('https://video.xx.fbcdn.net/second.mp4'), forms.sd1(SD)].join(','), SD)
        })

        //其後之命中可能屬頁面內之其他影片
        it('同一樣式只看第一個命中: 其無效時不取同樣式之第二個', async function() {
            await expectNone([forms.sd1(''), forms.sd1(SD)].join(','))
        })

        //各樣式取整個欄位值, 解碼後才判是否為http(s)網址: 值內含https://字樣者不因此有效, 亦不只取其中一段
        for (const k of Object.keys(forms)) {
            it(`值為blob網址者無效, 不取其內之https網址: ${forms[k]('...')}`, async function() {
                await expectNone(forms[k](`blob:${SD}`))
            })
            it(`斜線寫為\\/或\\u002F者解碼後有效: ${forms[k]('...')}`, async function() {
                await expectUrl(forms[k]('https:\\/\\/video.xx.fbcdn.net\\/sd.mp4'), SD)
                await expectUrl(forms[k]('https:\\u002F\\u002Fvideo.xx.fbcdn.net\\u002Fsd.mp4'), SD)
            })
            it(`查詢字串內含另一網址者取整個值: ${forms[k]('...')}`, async function() {
                await expectUrl(forms[k](`${SD}?u=https://other.example/x`), `${SD}?u=https://other.example/x`)
            })
        }

        //"src"為通用之欄位名(指令碼、圖片亦用), 其無效者略過而看下一個
        for (const [name, bad] of [...invalid, ['相對網址(未跳脫)', '/a.js'], ['data網址', 'data:image/png;base64,AA=='], ['協定相對網址', '//video.xx.fbcdn.net/a.js']]) {
            it(`"src"之前面者無效(${name}): 取其後第一個有效者`, async function() {
                await expectUrl([forms.sd4(bad), forms.sd4(SD), forms.sd4('https://video.xx.fbcdn.net/later.mp4')].join(','), SD)
            })
        }

        it('"src"全部無效: 固定訊息, 不發影片請求', async function() {
            await expectNone([forms.sd4(`blob:${SD}`), forms.sd4('/a.js'), forms.sd4('')].join(','))
        })

        it('http網址亦收', async function() {
            await expectUrl(forms.sd1('http://video.xx.fbcdn.net/v.mp4'), 'http://video.xx.fbcdn.net/v.mp4')
        })
    })

    describe('字串跳脫與控制字元', function() {
        //[名稱, 頁面內之字面, 解出之網址]
        const cases = [
            ['JSON之\\/與\\u0026', 'https:\\/\\/video.xx.fbcdn.net\\/v.mp4?a=1\\u0026b=2', 'https://video.xx.fbcdn.net/v.mp4?a=1&b=2'],
            ['JS之\\x26(兩位十六進位)', `${SD}?a=1\\x26b=2`, `${SD}?a=1&b=2`],
            ['JS之\\\'', `${SD}?a=it\\'s`, `${SD}?a=it's`],
            ['JS之\\u{26}', `${SD}?a=1\\u{26}b=2`, `${SD}?a=1&b=2`],
            ['十六進位之大小寫', `${SD}?a=\\x4A\\x4a\\u004A\\u004a`, `${SD}?a=JJJJ`],
            ['反斜線本身', `${SD}?a=b\\\\c`, `${SD}?a=b\\c`],
            ['代理對', `${SD}?a=\\ud83d\\ude00`, `${SD}?a=\u{1F600}`],
            ['碼位之上限10FFFF', `${SD}?a=\\u{10FFFF}`, `${SD}?a=\u{10FFFF}`],
            ['單字元跳脫\\b、\\f、\\v', `${SD}?a=\\b\\f\\v`, `${SD}?a=\b\f\v`],
            ['大寫\\X、\\U不是跳脫碼而為字元本身', `${SD}?a=\\X\\U`, `${SD}?a=XU`],
            //tab與換行依URL標準去除, 不論以跳脫或原字元出現
            ['跳脫之tab與換行', `${SD}?a=1\\t2\\r\\n3`, `${SD}?a=123`],
            ['原字元之tab與換行', `${SD}?a=1\t2\r\n3`, `${SD}?a=123`],
        ]
        for (const [name, raw, url] of cases) {
            it(`解出: ${name}`, async function() {
                await expectUrl(`sd_src:"${raw}"`, url)
                await expectUrl(`"browser_native_sd_url":"${raw}"`, url)
            })
        }

        //不合法之跳脫: 該候選無效(不以原生SyntaxError中斷)
        for (const raw of ['\\x2', '\\xg1', '\\u12', '\\u{}', '\\u{110000}', '\\u{12', '\\1', '\\0', '\\9', '\\']) {
            it(`不合法之跳脫視為無效: ${raw}`, async function() {
                await expectNone(`sd_src:"${SD}?a=${raw}"`)
            })
        }
    })

    describe('HTML實體', function() {
        const cases = [
            ['&amp;', `${SD}?a=1&amp;b=2`, `${SD}?a=1&b=2`],
            ['十六進位數值&#x26;', `${SD}?a=1&#x26;b=2`, `${SD}?a=1&b=2`],
            ['十六進位數值之大寫&#X2F;', 'https:&#X2F;&#x2f;video.xx.fbcdn.net/v.mp4', 'https://video.xx.fbcdn.net/v.mp4'],
            ['十進位數值&#38;', `${SD}?a=1&#38;b=2`, `${SD}?a=1&b=2`],
            ['&#39;、&lt;、&gt;', `${SD}?a=&#39;&lt;&gt;`, `${SD}?a='<>`],
            //只解一層
            ['&amp;#x26;只解為&#x26;', `${SD}?a=1&amp;#x26;b=2`, `${SD}?a=1&#x26;b=2`],
            ['&amp;amp;只解為&amp;', `${SD}?a=1&amp;amp;b=2`, `${SD}?a=1&amp;b=2`],
            //不以分號結尾者不是實體: 網址之參數名恰為實體名時不得改寫
            ['參數名恰為實體名(&copy=、&lt=、&not_x=)原樣', `${SD}?a=1&copy=2&lt=3&not_x=4`, `${SD}?a=1&copy=2&lt=3&not_x=4`],
            ['沒有此名之實體原樣', `${SD}?a=1&nosuch;b=2`, `${SD}?a=1&nosuch;b=2`],
            //開頭恰為舊式名稱(可省分號者)之未知名稱, 整個原樣, 不只解其前段
            ['開頭恰為舊式名稱之未知名稱原樣', `${SD}?a=1&notarealentity;&copyx;&ampx;&ltx;`, `${SD}?a=1&notarealentity;&copyx;&ampx;&ltx;`],
            ['解為分號之參照(&semi;、&#59;、&#x3B;)照常解開', `${SD}?a=1&semi;&#59;&#x3B;`, `${SD}?a=1;;;`],
        ]
        for (const [name, raw, url] of cases) {
            it(name, async function() {
                await expectUrl(`"browser_native_sd_url":"${raw}"`, url)
            })
        }

        for (const q of ['&quot;', '&#34;', '&#x22;']) {
            it(`鍵與值之引號為${q}者可取得`, async function() {
                await expectUrl(`${q}browser_native_sd_url${q}:${q}${SD}${q}`, SD)
            })
        }
    })

})
