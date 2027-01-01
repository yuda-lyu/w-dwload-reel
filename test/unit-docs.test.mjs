//公開文件與程式一致(帳本R-DOC-01): fp之拒收訊息清單、範例所用之選項、範例所示之進度數值
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import { installFakeFetch, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'
const MSG_WINNAME = 'invalid fp: must not contain a name that is reserved on Windows or ends with a dot or space'


describe('unit docs', function() {
    let fd

    before(function() {
        fd = tmpDir('unit-docs')
    })

    after(function() {
        fs.rmSync(fd, { recursive: true, force: true })
    })

    const readText = (fp) => fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n')

    //msgsIn, 文字內以反引號標示之fp拒收訊息(去重)
    const msgsIn = (s) => [...new Set([...s.matchAll(/`(invalid fp: [^`]+)`/g)].map((m) => m[1]))].sort()

    //actualMsgs, 實際呼叫所得之全部fp拒收訊息
    const actualMsgs = async () => {
        const file = path.join(fd, 'afile')
        fs.writeFileSync(file, 'x')
        const fps = [
            undefined,
            '   ',
            path.join(fd, 'x') + path.sep + ' ' + path.sep + 'a.mp4',
            `${fd}/a\0b.mp4`,
            `${fd}/a.mp4/`,
            path.join(fd, `${'a'.repeat(252)}.mp4`),
            fd,
            path.join(file, 'a.mp4'),
            ...(process.platform === 'win32' ? [path.join(fd, 'CON', 'a.mp4')] : []),
        ]
        const fake = installFakeFetch(() => {
            throw new Error('unexpected fetch')
        })
        try {
            const r = []
            for (const fp of fps) {
                r.push(await WDwloadReel(PAGE, fp).then(() => 'resolved', (err) => err))
            }
            //其他平台不套此項: 補入以比對同一份清單
            return [...new Set([...r, MSG_WINNAME])].sort()
        }
        finally {
            fake.restore()
        }
    }

    it('README之用法表列出全部fp拒收訊息, 且沒有不存在者', async function() {
        const md = readText('README.md')
        const table = md.slice(md.indexOf('存檔路徑 `fp`'), md.indexOf('寫入步驟之失敗不會留下'))
        const actual = await actualMsgs()
        assert.equal(actual.length, 9)
        assert.deepEqual(msgsIn(table), actual)
        assert.deepEqual(msgsIn(md), actual) //含〈Breaking changes〉: 全文不得有不存在之訊息
    })

    it('遮蔽之例外只屬查詢參數值: README兩處之敘述與實際一致', async function() {
        const fake = installFakeFetch(() => new Response(null, { status: 403, statusText: 'q=true c=null' }))
        const errOf = (url, opt) => WDwloadReel(url, path.join(fd, 'mask.mp4'), opt).then(() => 'resolved', (err) => err.message)
        try {
            assert.equal(await errOf(`${PAGE}?a=true&b=null`), 'HTTP 403 q=true c=null')
            assert.equal(await errOf(PAGE, { cookie: 'a=true; b=null' }), 'HTTP 403 q=*** c=***')
        }
        finally {
            fake.restore()
        }
        const md = readText('README.md')
        assert.ok(md.includes('查詢參數值為 `true`、`false`、`null` 者不取代;cookie 之值沒有此例外.'))
        assert.ok(md.includes('query parameter values that are `true`, `false` or `null` are not replaced, cookie values are)'))
    })

    //examplesOf, 文件內呼叫本函數之範例所傳之選項鍵
    const examplesOf = (s) => [...s.matchAll(/await WDwloadReel\([^{]*\{\n([\s\S]*?)\n[ *]*\}\)/g)].map((m) => m[1].split('\n').map((l) => /^[ *]*(\w+)\s*[,:]/.exec(l)).filter(Boolean).map((x) => x[1]))

    for (const [fp, n] of [['README.md', 2], ['g.mjs', 1], ['src/WDwloadReel.mjs', 1]]) {
        it(`範例只用已宣告之選項: ${fp}`, function() {
            const declared = [...readText('src/WDwloadReel.mjs').matchAll(/@param \{[^}]+\} \[opt\.(\w+)=/g)].map((m) => m[1])
            assert.deepEqual(declared, ['funProg', 'cookie', 'signal', 'debug', 'funLog'])
            const exs = examplesOf(readText(fp))
            assert.equal(exs.length, n)
            for (const keys of exs) {
                assert.ok(keys.length > 0)
                assert.deepEqual(keys.filter((k) => !declared.includes(k)), [])
            }
        })
    }

    for (const fp of ['README.md', 'g.mjs', 'src/WDwloadReel.mjs']) {
        it(`範例所示之進度合於公式(已下載/總量x99, 完成為100): ${fp}`, function() {
            const s = readText(fp)
            const ls = [...s.matchAll(/\/\/ prog ([\d.]+)% (\d+) (\d+)/g)].map((m) => [m[1], Number(m[2]), Number(m[3])])
            const len = Number(/\/\/ len (\d+)/.exec(s)[1])
            assert.equal(ls.length, 4)
            for (const [prog, nn, na] of ls.slice(0, -1)) {
                assert.equal(prog, (nn / na * 99).toFixed(2))
                assert.equal(na, len)
            }
            assert.deepEqual(ls.at(-1), ['100.00', len, len])
        })
    }

})
