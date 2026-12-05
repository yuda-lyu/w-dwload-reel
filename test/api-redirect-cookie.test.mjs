//以本機HTTP伺服器與Node內建fetch走真實路徑(替身只改寫目標位址), 驗redirect:'manual'之回應、各跳之cookie與轉址檢查(帳本R-COOKIE-02、R-REDIRECT-01)
import assert from 'assert'
import fs from 'fs'
import http from 'http'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { OPT_COOKIE, URL_VIDEO, genPage, genMp4, tmpDir } from './tools/fixtures.mjs'


describe('api redirect/cookie', function() {
    let fd
    let net
    let srv
    let base
    let fetchOriginal
    let mp4
    let seen = []

    before(async function() {
        fd = tmpDir('api-redirect-cookie')
        net = installNetGuard()
        mp4 = genMp4(256 * 1024)

        //伺服器: 路徑為/<原主機>/<原路徑>
        srv = http.createServer((req, res) => {
            const m = /^\/([^/]+)(\/.*)$/.exec(req.url)
            const host = m[1]
            const p = m[2]
            const cookie = req.headers.cookie
            seen.push({ host, p, cookie: cookie === undefined ? 'none' : (cookie === OPT_COOKIE ? 'opt' : 'other') })
            if (host === 'fb.watch') {
                res.writeHead(302, { location: 'https://www.facebook.com/reel/1' })
                res.end('moved')
            }
            else if (p === '/out') {
                res.writeHead(302, { location: 'https://evil.example/steal' })
                res.end('moved')
            }
            else if (host === 'video.xx.fbcdn.net') {
                res.writeHead(200, { 'content-length': mp4.length })
                res.end(mp4)
            }
            else {
                res.writeHead(200, { 'content-type': 'text/html' })
                res.end(genPage())
            }
        })
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        base = `http://127.0.0.1:${srv.address().port}`

        //fetch替身只改寫位址, init原樣交給內建fetch
        fetchOriginal = globalThis.fetch
        globalThis.fetch = (u, init) => {
            const x = new URL(String(u))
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

    beforeEach(function() {
        seen = []
    })

    it('fb.watch轉到www.facebook.com: 只有facebook.com那一跳帶cookie, 影片請求不帶, 檔案內容相符', async function() {
        const fp = path.join(fd, 'a.mp4')
        assert.strictEqual(await WDwloadReel('https://fb.watch/abc/', fp, { cookie: OPT_COOKIE }), 'ok')
        assert.deepStrictEqual(seen.map((s) => [s.host, s.cookie]), [
            ['fb.watch', 'none'],
            ['www.facebook.com', 'opt'],
            [new URL(URL_VIDEO).host, 'none'],
        ])
        assert.ok(fs.readFileSync(fp).equals(mp4))
    })

    it('facebook.com轉到他網域: 拒絕且不向他網域發請求', async function() {
        await assert.rejects(
            () => WDwloadReel('https://www.facebook.com/out', path.join(fd, 'b.mp4'), { cookie: OPT_COOKIE }),
            (err) => err.message === 'redirect target is not a https url of facebook.com or fb.watch'
        )
        assert.deepStrictEqual(seen.map((s) => s.host), ['www.facebook.com'])
    })

    it('未給opt.cookie: 沒有任何請求帶cookie', async function() {
        assert.strictEqual(await WDwloadReel('https://www.facebook.com/reel/1', path.join(fd, 'c.mp4')), 'ok')
        assert.deepStrictEqual(seen.map((s) => s.cookie), ['none', 'none'])
    })

})
