//下載行為(帳本R-PARSE-01、R-URL-01): 預設以本機夾具驗下載到完整之mp4, 不連網
//連外實跑(驗對方頁面格式仍可解析)僅於環境變數WDWLOAD_REEL_LIVE=1時執行, 需要cookie者另設WDWLOAD_REEL_COOKIE
import fs from 'fs'
import path from 'path'
import assert from 'assert'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, respondMp4, tmpDir } from './tools/fixtures.mjs'


const URL_REEL = 'https://www.facebook.com/reel/3403300299820247'


//check, 下載檔之完整性: 檔首之box型別(mp4位元組4~7)與大小
const check = (fp) => {
    let len = fs.statSync(fp).size
    let boxType = fs.readFileSync(fp).subarray(4, 8).toString('latin1')
    return { len, boxType }
}


describe('WDwloadReel', function() {
    let fd

    before(function() {
        fd = tmpDir('WDwloadReel')
    })

    after(function() {
        fs.rmSync(fd, { recursive: true, force: true })
    })

    it('download', async function() {
        let net = installNetGuard()
        let mp4 = genMp4(2 * 1024 * 1024)
        let fake = installFakeFetch((u) => (u === URL_VIDEO ? respondMp4(mp4) : respondHtml(genPage())))
        let fp = path.join(fd, 'abc.mp4')
        let progs = []
        try {
            assert.strictEqual(await WDwloadReel(URL_REEL, fp, { funProg: (p) => progs.push(p) }), 'ok')
        }
        finally {
            fake.restore()
            net.restore()
        }
        assert.deepStrictEqual(net.violations, [])
        let { len, boxType } = check(fp)
        assert.strictEqual(boxType, 'ftyp')
        assert.strictEqual(len, mp4.length)
        assert.strictEqual(progs[progs.length - 1], 100)
        assert.ok(progs.every((p, i) => i === 0 || p >= progs[i - 1]))
    })

    //外部影片之編碼與位元組數由對方決定,會隨對方改版而變,故只驗下載到完整之 mp4,不比對確切大小
    it('download (live, 需環境變數WDWLOAD_REEL_LIVE=1)', async function() {
        if (process.env.WDWLOAD_REEL_LIVE !== '1') {
            this.skip()
        }
        let fp = path.join(fd, 'live.mp4')
        await WDwloadReel(URL_REEL, fp, {
            cookie: process.env.WDWLOAD_REEL_COOKIE,
        })
        let { len, boxType } = check(fp)
        assert.strictEqual(boxType, 'ftyp')
        assert.ok(len > 1024 * 1024, `下載檔過小: ${len}`)
    })

})
