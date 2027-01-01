//相對之fp於呼叫當下定案(帳本R-FP-02): 呼叫端其後切換工作目錄不影響寫到何處; 全程以替身fetch, 不連網
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import cp from 'child_process'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, respondMp4, tmpDir } from './tools/fixtures.mjs'


describe('unit cwd', function() {

    let fd
    let child = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tools', 'lateChdirChild.mjs')

    before(function() {
        fd = tmpDir('unit-cwd')
    })

    after(function() {
        fs.rmSync(fd, { recursive: true, force: true })
    })

    //snapshot, 夾內各項目之相對路徑、大小、修改時間與內容雜湊
    let snapshot = (d) => fs.readdirSync(d, { recursive: true }).sort().map((name) => {
        let s = fs.statSync(path.join(d, name))
        if (!s.isFile()) {
            return `${name}/`
        }
        return `${name} ${s.size} ${s.mtimeMs} ${crypto.createHash('sha256').update(fs.readFileSync(path.join(d, name))).digest('hex')}`
    })

    ;[
        ['rel', 'out.mp4'],
        ['dot', 'out.mp4'],
        ['new-folder', 'new/out.mp4'],
        ['abs', 'out.mp4'],
    ].forEach(([name, out]) => {
        it(`${name}: 呼叫後立即切換工作目錄, 仍寫至呼叫當下之夾, 另一夾之項目不變`, function() {
            let A = path.resolve(fd, name, 'A')
            let B = path.resolve(fd, name, 'B')
            fs.mkdirSync(A, { recursive: true })
            fs.mkdirSync(path.join(B, 'new'), { recursive: true })
            fs.writeFileSync(path.join(B, 'out.mp4'), 'VICTIM')
            fs.writeFileSync(path.join(B, 'new', 'out.mp4'), 'VICTIM')
            let before_ = snapshot(B)

            let r = cp.spawnSync(process.execPath, [child, A, B, name], { encoding: 'utf8', timeout: 60000, windowsHide: true })
            assert.equal(r.status, 0, r.stderr)

            assert.deepEqual(JSON.parse(r.stdout), { ok: 'ok', violations: [] })
            assert.deepEqual(snapshot(B), before_)
            assert.ok(fs.readFileSync(path.join(A, out)).equals(genMp4(4096)))
        })
    })

    it('取不到工作目錄時, 相對之fp仍由寫檔處回報固定訊息, 不丟出轉換時之例外', async function() {
        let net = installNetGuard()
        let fake = installFakeFetch((u) => (u === URL_VIDEO ? respondMp4(genMp4(4096)) : respondHtml(genPage())))
        let fp = path.join(fd, 'nocwd.mp4') //相對路徑
        let cwd = process.cwd
        process.cwd = () => {
            throw Object.assign(new Error('ENOENT: uv_cwd'), { code: 'ENOENT' })
        }
        let r
        try {
            r = await WDwloadReel('https://www.facebook.com/reel/1', fp).then(() => 'resolve', (err) => [err.message ?? err, err.code])
        }
        finally {
            process.cwd = cwd
            fake.restore()
            net.restore()
        }

        assert.deepStrictEqual(r, ['write mp4 fail', 'ENOENT'])
        assert.equal(fs.existsSync(fp), false)
        assert.deepEqual(net.violations, [])
    })

})
