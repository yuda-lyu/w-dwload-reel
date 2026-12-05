//守門: 原始碼與建置產物不得有寫死之cookie(帳本R-CRED-01); 以鍵名樣式比對, 不比對值
//docs/由發布流程重建, 本測試不涵蓋, 發布後以 node test/tools/credentialScan.mjs docs 盤點
import assert from 'assert'
import path from 'path'
import { fileURLToPath } from 'url'
import { scanText, scanPath } from './tools/credentialScan.mjs'


const ROOT = fileURLToPath(new URL('..', import.meta.url))
const at = (p) => path.join(ROOT, p)


//fmt, 只帶檔、行號與樣式名
const fmt = (hits) => hits.map((h) => `${h.file}:${h.line}[${h.pattern}]`).join(', ')


describe('unit no-hardcoded-credential', function() {

    describe('掃描器自測(樣本以字串拼接組出, 避免本檔自身命中)', function() {
        const c = 'coo' + 'kie'
        const positives = [
            ['物件屬性', `'${c}': 'a=1'`],
            ['中括號存取', `headers['${c}'] = 'a=1'`],
            ['點號屬性(大寫)', `headers.${c.toUpperCase()}="a=1"`],
            ['set呼叫', `headers.set('${c}', 'a=1')`],
            ['樣板字串', `${c}: \`a=1\``],
            ['JSON跳脫引號', `"sourcesContent":["\\"${c}\\": \\"a=1\\""]`],
            ['兩組鍵名', 'const x = \'da' + 'tr=aa; s' + 'b=bb\''],
            ['兩組鍵名(前有其他鍵)', 'const x = "locale=en_US; da' + 'tr=aa; s' + 'b=bb"'],
            ['c_user真實值格式', 'q = "c_us' + 'er=' + '1'.repeat(15) + '"'],
            ['xs真實值格式', 'q = "x' + 's=12%3Aabcdefgh%3A2"'],
            ['datr真實值格式', 'q = "da' + 'tr=' + 'A'.repeat(24) + '"'],
        ]
        for (const [name, text] of positives) {
            it(`命中: ${name}`, function() {
                assert.ok(scanText(text).length > 0, `not detected: ${name}`)
            })
        }

        const negatives = [
            ['指定變數', `headers.${c} = ${c}`],
            ['錯誤訊息', `'invalid opt.${c}: must be a non-empty string'`],
            ['環境變數', `{ ${c}: process.env.FB_COOKIE }`],
            ['讀取呼叫', `rd.strict('${c}', null, isCookie, 'a string')`],
            ['壓縮碼之短識別字', 'var fr=1,sb=2;xs=t'],
            ['壓縮碼之字串後接短識別字', 'a="x";sb=1;xs=2'],
            ['比較', `if (${c} !== null) {}`],
        ]
        for (const [name, text] of negatives) {
            it(`不命中: ${name}`, function() {
                assert.deepStrictEqual(scanText(text), [])
            })
        }
    })

    for (const p of ['src', 'dist', 'toolg', 'sgud', 'g.mjs', 'README.md']) {
        it(`無寫死之cookie: ${p}`, function() {
            const r = scanPath(at(p))
            assert.ok(r.files.length > 0, `no file scanned in ${p}`)
            assert.ok(r.hits.length === 0, fmt(r.hits))
        })
    }

    it('無寫死之cookie: test(只比真實值格式, 測試假值不計)', function() {
        const r = scanPath(at('test'), ['realValue'])
        assert.ok(r.files.length >= 3, `scanned files: ${r.files.length}`)
        assert.ok(r.hits.length === 0, fmt(r.hits))
    })

    it('掃描範圍含原始碼與建置產物主檔', function() {
        const names = [...scanPath(at('src')).files, ...scanPath(at('dist')).files].map((f) => path.basename(f))
        assert.ok(names.includes('WDwloadReel.mjs'))
        assert.ok(names.includes('w-dwload-reel.umd.js'))
    })

})
