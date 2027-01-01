//影片內容之檢核(帳本R-MP4-01): ftyp box之品牌、收到前256位元組即判、沒有本體之回應; 全程以替身fetch, 不連網
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WDwloadReel from '../src/WDwloadReel.mjs'
import installNetGuard from './tools/netGuard.mjs'
import { URL_VIDEO, genPage, installFakeFetch, respondHtml, tmpDir } from './tools/fixtures.mjs'


const PAGE = 'https://www.facebook.com/reel/1'


//genFile, 檔首為ftyp box之內容: 主品牌、次版本4位元組、相容品牌; opt.size可另給box長度欄之值, opt.total為總長度
const genFile = (major, compats = [], opt = {}) => {
    const { size = 16 + compats.length * 4, minor = '\0\0\0\0', total = 512 } = opt
    const head = Buffer.alloc(8)
    head.writeUInt32BE(size, 0)
    head.write('ftyp', 4, 'latin1')
    const buf = Buffer.concat([head, Buffer.from([major, minor, ...compats].join(''), 'latin1')])
    return Buffer.concat([buf, Buffer.alloc(Math.max(0, total - buf.length))])
}


describe('unit mp4-head', function() {
    let fd
    let net
    let nOut = 0

    before(function() {
        fd = tmpDir('unit-mp4-head')
        net = installNetGuard()
    })

    after(function() {
        net.restore()
        fs.rmSync(fd, { recursive: true, force: true })
        assert.deepEqual(net.violations, [])
    })

    //save, 以所給之影片回應下載, 回結果與所寫之檔(未寫為null)
    const save = async (respond) => {
        const fp = path.join(fd, `o${++nOut}.mp4`)
        const fake = installFakeFetch((u) => (u === URL_VIDEO ? respond() : respondHtml(genPage())))
        try {
            const r = await WDwloadReel(PAGE, fp).then((v) => v, (err) => err)
            return { r, saved: fs.existsSync(fp) ? fs.readFileSync(fp) : null }
        }
        finally {
            fake.restore()
        }
    }
    const expectOk = async (buf) => {
        const { r, saved } = await save(() => new Response(buf, { status: 200 }))
        assert.equal(r, 'ok')
        assert.ok(saved.equals(buf))
    }
    const expectInvalid = async (buf) => {
        const { r, saved } = await save(() => new Response(buf, { status: 200 }))
        assert.equal(r, `downloaded but not valid mp4 (first 16 bytes: ${buf.subarray(0, 16).toString('hex')})`)
        assert.equal(saved, null)
    }

    describe('主品牌', function() {
        for (const b of ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'iso8', 'mp41', 'mp42', 'mp4v', 'avc1', 'dash', 'M4V ', 'MSNV', '3gp5', 'qt  ']) {
            it(`影片類收: ${JSON.stringify(b)}`, async function() {
                await expectOk(genFile(b))
            })
        }

        for (const b of ['heic', 'heix', 'mif1', 'msf1', 'avif', 'avis', 'jp2 ', 'jpx ', 'M4A ', 'M4B ']) {
            //圖片序列與純音訊檔之相容品牌常含isom、mp42等, 不因此視為影片
            it(`非影片類拒, 相容品牌含影片類者亦同: ${JSON.stringify(b)}`, async function() {
                await expectInvalid(genFile(b))
                await expectInvalid(genFile(b, ['isom', 'mp42']))
            })
        }

        it('不明品牌收(不把真的mp4判為無效)', async function() {
            await expectOk(genFile('zzzz'))
        })
    })

    describe('相容品牌(主品牌不明時)', function() {
        it('只含圖片類: 拒', async function() {
            await expectInvalid(genFile('zzzz', ['mif1', 'heic']))
        })

        it('同時含影片類: 收', async function() {
            await expectOk(genFile('zzzz', ['mif1', 'isom']))
        })

        it('主品牌為影片類而相容品牌含純音訊類(常見之m4v): 收', async function() {
            await expectOk(genFile('M4V ', ['M4V ', 'M4A ', 'mp42', 'isom']))
        })

        it('box內之最後一個相容品牌亦計入', async function() {
            await expectInvalid(genFile('zzzz', ['heic']))
            await expectInvalid(genFile('zzzz', ['yyyy', 'heic']))
        })

        it('次版本之4個位元組不是品牌', async function() {
            await expectOk(genFile('zzzz', [], { minor: 'heic' }))
        })

        it('box長度以外之內容不是品牌(含不足一個品牌之餘數)', async function() {
            await expectOk(genFile('zzzz', ['heic'], { size: 16 }))
            await expectOk(genFile('zzzz', ['heic'], { size: 19 }))
        })
    })

    describe('不是ftyp者拒', function() {
        it('HTML', async function() {
            await expectInvalid(Buffer.from(`<!DOCTYPE html>${'x'.repeat(500)}`))
        })

        //各位元組之最高位元為1者不是ftyp(以7位元解讀時會看成ftyp)
        it('最高位元為1之位元組不得視為相符', async function() {
            const a = genFile('isom')
            for (let i = 4; i < 12; i++) {
                a[i] |= 0x80
            }
            await expectInvalid(a)
        })

        it('空內容', async function() {
            await expectInvalid(Buffer.alloc(0))
        })

        it('不足12位元組(主品牌不完整)', async function() {
            await expectInvalid(genFile('isom', [], { total: 0 }).subarray(0, 11))
        })

        it('恰12位元組(主品牌完整): 收', async function() {
            await expectOk(genFile('isom', [], { total: 0 }).subarray(0, 12))
        })
    })

    describe('收到前256位元組即判, 不合者不下載其餘', function() {
        //pull, 逐塊供應之影片回應, 記錄已供應之塊數與是否被取消
        const feed = async (sizes, src) => {
            const st = { n: 0, cancelled: 0 }
            const { r, saved } = await save(() => new Response(new ReadableStream({
                pull(c) {
                    const i = sizes.slice(0, st.n).reduce((a, b) => a + b, 0)
                    c.enqueue(src.subarray(i, i + sizes[st.n]))
                    st.n++
                    if (st.n === sizes.length) {
                        c.close()
                    }
                },
                cancel() {
                    st.cancelled++
                },
            }, { highWaterMark: 0 }), { status: 200 }))
            return { r, saved, ...st }
        }
        const html = Buffer.alloc(100000, 'x')

        for (const [sizes, n] of [[[256, 100, 100], 1], [[255, 1, 100, 100], 2], [[255, 100, 100], 2], [[60000, 100, 100], 1]]) {
            it(`塊長${sizes.join('、')}: 供應${n}塊後即停並取消其餘`, async function() {
                const o = await feed(sizes, html)
                assert.ok(o.r.startsWith('downloaded but not valid mp4 '))
                assert.equal(o.n, n)
                assert.equal(o.cancelled, 1)
                assert.equal(o.saved, null)
            })
        }

        //判定只看前256位元組, 故結果不隨分塊方式而變: 主品牌不明, 相容品牌先列圖片類, 影片類分別落在第252位元組(計入)與第256位元組(不計入)
        for (const [at, ok] of [[252, true], [256, false]]) {
            for (const sizes of [[1000], [256, 744], [200, 200, 600]]) {
                it(`影片類之相容品牌位於第${at}位元組, 塊長${sizes.join('、')}: ${ok ? '收' : '拒'}`, async function() {
                    const compat = ['heic', ...Array(100).fill('zzzz')]
                    compat[(at - 16) / 4] = 'iso4'
                    const src = genFile('zzzz', compat, { total: 1000 })
                    assert.equal(src.indexOf('iso4'), at)
                    const o = await feed(sizes, src)
                    assert.equal(o.r === 'ok', ok)
                    assert.equal(o.saved !== null, ok)
                })
            }
        }

        //判定時經Buffer.concat產出者只有前256位元組; 其餘只有寫檔前之全部內容
        for (const sizes of [[60000, 100, 100], [100, 100, 60000]]) {
            it(`塊長${sizes.join('、')}: 判定只複製前256位元組`, async function() {
                const total = sizes.reduce((a, b) => a + b, 0)
                const src = genFile('isom', [], { total })
                const org = Buffer.concat
                const lens = []
                let o
                try {
                    o = await save(() => {
                        Buffer.concat = (list, length) => {
                            const r = org.call(Buffer, list, length)
                            lens.push(r.length)
                            return r
                        }
                        let i = 0
                        let n = 0
                        return new Response(new ReadableStream({
                            pull(c) {
                                c.enqueue(src.subarray(i, i + sizes[n]))
                                i += sizes[n++]
                                if (n === sizes.length) {
                                    c.close()
                                }
                            },
                        }, { highWaterMark: 0 }), { status: 200 })
                    })
                }
                finally {
                    Buffer.concat = org
                }
                assert.equal(o.r, 'ok')
                assert.deepEqual(lens, [256, total])
                assert.ok(o.saved.equals(src))
            })
        }

        it('分成小塊之有效mp4: 全部收完, 內容完整', async function() {
            const src = genFile('zzzz', ['iso4'], { total: 700 })
            const o = await feed([3, 5, 6, 200, 400, 86], src)
            assert.equal(o.r, 'ok')
            assert.equal(o.n, 6)
            assert.equal(o.cancelled, 0)
            assert.ok(o.saved.equals(src))
        })
    })

    describe('成功而沒有本體之回應', function() {
        for (const status of [204, 205]) {
            it(`${status}: 固定訊息, 不寫檔`, async function() {
                const { r, saved } = await save(() => new Response(null, { status }))
                assert.equal(r, 'video response has no body')
                assert.equal(saved, null)
            })
        }
    })

})
