//未使用之欄位缺漏或格式非法不使下載失敗(帳本R-PARSE-01); 全程以替身fetch, 不連網
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import {
    URL_VIDEO,
    genPage,
    genMp4,
    installFakeFetch,
    respondHtml,
    respondMp4,
    tmpDir
} from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'


describe('unit unused-fields', function() {
    let fd
    let net
    let fake
    let mp4

    before(function() {
        fd = tmpDir('unit-unused-fields')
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

    const cases = [
        ['無playable_duration_in_ms', { duration: null }],
        ['duration格式非數字', { duration: '"playable_duration_in_ms":null' }],
        ['標題含非法跳脫', { title: 'a \\x b' }],
        ['標題含單一反斜線結尾', { title: 'abc\\' }],
        ['無標題', { title: null }],
        ['縮圖含非法跳脫', { thumbnail: '"preferred_thumbnail":{"image":{"uri":"https:\\/\\/a\\q"' }],
        ['無縮圖', { thumbnail: null }],
    ]
    let n = 0
    for (const [name, opt] of cases) {
        it(`下載成功: ${name}`, async function() {
            fake = installFakeFetch((u) => (u === URL_VIDEO ? respondMp4(mp4) : respondHtml(genPage(opt))))
            const fp = path.join(fd, `out-${++n}.mp4`)
            assert.strictEqual(await WDwloadReel(PAGE, fp), 'ok')
            assert.ok(fs.readFileSync(fp).equals(mp4))
        })
    }

    it('優先使用hd網址', async function() {
        const hd = 'https://video.xx.fbcdn.net/v/hd.mp4'
        fake = installFakeFetch((u) => (u === hd ? respondMp4(mp4) : respondHtml(genPage({ hd }))))
        assert.strictEqual(await WDwloadReel(PAGE, path.join(fd, 'hd.mp4')), 'ok')
        assert.strictEqual(fake.calls[1].url, hd)
    })

    it('頁面無任何影片網址: 拒絕', async function() {
        fake = installFakeFetch(() => respondHtml(genPage({ sd: null })))
        await assert.rejects(() => WDwloadReel(PAGE, path.join(fd, 'none.mp4')), (err) => err === 'no video url found in page')
        assert.ok(!fs.existsSync(path.join(fd, 'none.mp4')))
    })

})
