//fp事前檢測(帳本R-FP-01)、建夾與原子寫入(帳本R-WRITE-01); 全程以替身fetch, 不連網; 落點一律在test/_tmp/unit-fp-write之下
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

const MSG_EMPTY = 'invalid fp: must be a non-empty string'
const MSG_BLANK = 'invalid fp: must be a non-blank string'
const MSG_NUL = 'invalid fp: must not contain a NUL character'
const MSG_PATH = 'invalid fp: must be a file path'
const MSG_KIND = 'invalid fp: must be a file or not exist'
const MSG_UNDER = 'invalid fp: must be under a folder'
const MSG_LONG = 'invalid fp: file name too long'
const MSG_WRITE = 'write mp4 fail'


describe('unit fp/write', function() {
    let fd
    let net
    let fake
    let mp4

    before(function() {
        fd = tmpDir('unit-fp-write')
        net = installNetGuard()
        mp4 = genMp4(64 * 1024)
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

    //noFetch, 事前檢測之案: 任何請求皆視為失敗(亦使漏檢時不會寫任何檔)
    const noFetch = () => {
        throw new Error('unexpected fetch')
    }

    //sub, 每案各自之子夾
    let nSub = 0
    const sub = () => {
        const d = path.join(fd, `c${++nSub}`)
        fs.mkdirSync(d, { recursive: true })
        return d
    }

    //rejection, 取得reject之值(未reject即失敗)
    const rejection = async (pm) => {
        try {
            await pm
        }
        catch (err) {
            return err
        }
        assert.fail('expected rejection, resolved')
    }

    //expectWriteFail, 寫檔失敗案共同之斷言: reject固定訊息與系統錯誤碼, 不回報100
    const expectWriteFail = async (fp, codes) => {
        const progs = []
        fake = installFakeFetch(okHandler)
        const err = await rejection(WDwloadReel(PAGE, fp, { funProg: (p) => progs.push(p) }))
        assert.ok(err instanceof Error)
        assert.strictEqual(err.message, MSG_WRITE)
        assert.ok(codes.includes(err.code), `code=${err.code}`)
        assert.ok(!progs.includes(100))
    }

    //read, 檔案內容
    const read = (fp) => fs.readFileSync(fp)

    //link, 建立指向資料夾之junction(POSIX上為資料夾符號連結); 目標用絕對路徑
    const link = (target, linkPath) => fs.symlinkSync(path.resolve(target), linkPath, 'junction')

    //expectEarly, 事前拒收: 一個請求都不發(假服務計數), reject固定訊息
    const expectEarly = async (fp, msg) => {
        //同一案可能呼叫多次, 故各自裝卸替身(只靠afterEach卸最後一個會把前一個留在globalThis.fetch)
        const f = installFakeFetch(okHandler)
        let err
        try {
            await WDwloadReel(PAGE, fp)
        }
        catch (e) {
            err = e
        }
        finally {
            f.restore()
        }
        assert.strictEqual(f.calls.length, 0, `requests=${f.calls.length}`)
        assert.strictEqual(err, msg)
    }

    describe('fp事前檢測(R-FP-01): 不合即拒, 先於任何請求, 訊息不帶值', function() {
        const values = [
            ['undefined', () => undefined, MSG_EMPTY],
            ['null', () => null, MSG_EMPTY],
            ['數字', () => 123, MSG_EMPTY],
            ['物件', () => ({}), MSG_EMPTY],
            ['包裝字串', () => new String(path.join(fd, 'a.mp4')), MSG_EMPTY], // eslint-disable-line no-new-wrappers
            ['空字串', () => '', MSG_EMPTY],
            ['純空白', () => '   ', MSG_BLANK],
            ['全形空白', () => '　', MSG_BLANK],
            ['tab與換行', () => '\t\n', MSG_BLANK],
            ['含NUL', () => `${fd}/a\u0000b.mp4`, MSG_NUL],
            ['尾端斜線', () => `${fd}/a.mp4/`, MSG_PATH],
            ['尾端反斜線', () => `${fd}/a.mp4\\`, MSG_PATH],
            ['最末段為.', () => `${fd}/.`, MSG_PATH],
            ['最末段為..', () => `${fd}/..`, MSG_PATH],
            ['保留裝置名', () => `${fd}/con.mp4`, MSG_PATH],
            ['含?', () => `${fd}/a?.mp4`, MSG_PATH],
            ['尾端點', () => `${fd}/a.mp4.`, MSG_PATH],
            ['尾端空白', () => `${fd}/a.mp4 `, MSG_PATH],
        ]
        for (const [name, getFp, msg] of values) {
            it(`拒收: ${name}`, async function() {
                fake = installFakeFetch(noFetch)
                const err = await rejection(WDwloadReel(PAGE, getFp()))
                assert.strictEqual(err, msg)
                assert.strictEqual(fake.calls.length, 0)
            })
        }

        it('拒收: 既存之資料夾', async function() {
            const d = sub()
            const target = path.join(d, 'adir')
            fs.mkdirSync(target)
            fake = installFakeFetch(noFetch)
            const err = await rejection(WDwloadReel(PAGE, target))
            assert.strictEqual(err, MSG_KIND)
            assert.strictEqual(fake.calls.length, 0)
            assert.strictEqual(fs.statSync(target).isDirectory(), true)
        })

        it('拒收: 指向資料夾之junction, 目標不受影響', async function() {
            const d = sub()
            const target = path.join(d, 'real')
            const jn = path.join(d, 'jn')
            fs.mkdirSync(target)
            fs.writeFileSync(path.join(target, 'keep.txt'), 'keep')
            link(target, jn)
            fake = installFakeFetch(noFetch)
            const err = await rejection(WDwloadReel(PAGE, jn))
            assert.strictEqual(err, MSG_KIND)
            assert.strictEqual(fake.calls.length, 0)
            fs.rmSync(jn, { force: true })
            assert.deepStrictEqual(fs.readdirSync(target), ['keep.txt'])
            assert.strictEqual(String(read(path.join(target, 'keep.txt'))), 'keep')
        })

        it('拒收: 懸空之連結(junction), 不於所指處建立任何項目', async function() {
            const d = sub()
            const gone = path.join(d, 'gone')
            const jn = path.join(d, 'jn')
            link(gone, jn)
            await expectEarly(jn, MSG_KIND)
            assert.strictEqual(fs.existsSync(gone), false)
            assert.strictEqual(fs.lstatSync(jn).isSymbolicLink(), true)
            fs.rmSync(jn, { force: true })
        })

        it('拒收: 連結循環(junction)', async function() {
            const d = sub()
            const la = path.join(d, 'la')
            const lb = path.join(d, 'lb')
            link(lb, la)
            link(la, lb)
            try {
                await expectEarly(la, MSG_KIND)
            }
            finally {
                fs.rmSync(la, { force: true })
                fs.rmSync(lb, { force: true })
            }
        })

        it('拒收: 指向檔案之junction(Windows), 該檔不變', async function() {
            if (process.platform !== 'win32') {
                this.skip()
            }
            const d = sub()
            const target = path.join(d, 'afile')
            const jn = path.join(d, 'jn')
            fs.writeFileSync(target, 'x')
            link(target, jn)
            try {
                await expectEarly(jn, MSG_KIND)
                await expectEarly(path.join(jn, 'a.mp4'), MSG_UNDER)
            }
            finally {
                fs.rmSync(jn, { force: true })
            }
            assert.strictEqual(String(read(target)), 'x')
        })

        it('拒收: 特殊檔(替身之stat呈非一般檔非資料夾: FIFO、裝置檔、socket)', async function() {
            const d = sub()
            const fp = path.join(d, 'pipe.mp4')
            const original = fs.statSync
            fs.statSync = (p, ...a) => (p === fp ? { isFile: () => false, isDirectory: () => false } : original(p, ...a))
            try {
                await expectEarly(fp, MSG_KIND)
            }
            finally {
                fs.statSync = original
            }
        })

        it('拒收: 最末段檔名256個字元(超過上限), 不建立任何項目', async function() {
            const d = sub()
            await expectEarly(path.join(d, `${'a'.repeat(252)}.mp4`), MSG_LONG)
            assert.deepStrictEqual(fs.readdirSync(d), [])
        })

        //邊界: 255個字元(Windows之UTF-16碼元與其他平台之位元組皆為255)收, 實際寫得進去
        it('邊界: 最末段檔名255個字元者收, 完整寫入', async function() {
            const d = sub()
            const name = `${'a'.repeat(251)}.mp4`
            fake = installFakeFetch(okHandler)
            assert.strictEqual(await WDwloadReel(PAGE, path.join(d, name)), 'ok')
            assert.ok(read(path.join(d, name)).equals(mp4))
            assert.deepStrictEqual(fs.readdirSync(d), [name])
        })

        //denyStat, 使指定路徑之stat與lstat拋指定錯誤碼(讀不到狀態: 權限不足、被系統占用)
        const denyStat = async (target, code, fn) => {
            const o = { statSync: fs.statSync, lstatSync: fs.lstatSync }
            const deny = (f) => (p, ...a) => {
                if (p === target) {
                    throw Object.assign(new Error(code), { code })
                }
                return f(p, ...a)
            }
            Object.assign(fs, { statSync: deny(o.statSync), lstatSync: deny(o.lstatSync) })
            try {
                await fn()
            }
            finally {
                Object.assign(fs, o)
            }
        }

        it('拒收: 既有檔讀不到狀態(替身: stat、lstat拋EPERM), 該檔不變', async function() {
            const d = sub()
            const fp = path.join(d, 'locked.mp4')
            fs.writeFileSync(fp, 'OLD-CONTENT')
            await denyStat(fp, 'EPERM', () => expectEarly(fp, MSG_KIND))
            assert.strictEqual(String(read(fp)), 'OLD-CONTENT')
        })

        it('拒收: 上層讀不到狀態(替身: stat、lstat拋EACCES)', async function() {
            const d = sub()
            const up = path.join(d, 'denied')
            fs.mkdirSync(up)
            await denyStat(up, 'EACCES', () => expectEarly(path.join(up, 'a.mp4'), MSG_UNDER))
            assert.deepStrictEqual(fs.readdirSync(up), [])
        })

        const underFile = [
            ['直接上層為檔案', (base) => path.join(base, 'a.mp4')],
            ['更上層含檔案', (base) => path.join(base, 'q', 'r', 'a.mp4')],
        ]
        for (const [name, getFp] of underFile) {
            it(`拒收: ${name}, 該檔不變`, async function() {
                const d = sub()
                const base = path.join(d, 'afile')
                fs.writeFileSync(base, 'x')
                await expectEarly(getFp(base), MSG_UNDER)
                assert.strictEqual(String(read(base)), 'x')
                assert.deepStrictEqual(fs.readdirSync(d), ['afile'])
            })
        }

        const underDangling = [
            ['直接上層為懸空之連結', (jn) => path.join(jn, 'a.mp4')],
            ['更上層為懸空之連結', (jn) => path.join(jn, 'q', 'a.mp4')],
        ]
        for (const [name, getFp] of underDangling) {
            it(`拒收: ${name}, 不於所指處建立任何項目`, async function() {
                const d = sub()
                const gone = path.join(d, 'gone')
                const jn = path.join(d, 'jn')
                link(gone, jn)
                try {
                    await expectEarly(getFp(jn), MSG_UNDER)
                }
                finally {
                    fs.rmSync(jn, { force: true })
                }
                assert.strictEqual(fs.existsSync(gone), false)
            })
        }

        it('拒收: 上層為連結循環', async function() {
            const d = sub()
            const la = path.join(d, 'la')
            const lb = path.join(d, 'lb')
            link(lb, la)
            link(la, lb)
            try {
                await expectEarly(path.join(la, 'a.mp4'), MSG_UNDER)
            }
            finally {
                fs.rmSync(la, { force: true })
                fs.rmSync(lb, { force: true })
            }
        })

        it('拒收: 上查至根仍無任何項目(替身: 全部路徑查無)', async function() {
            const d = sub()
            const original = { statSync: fs.statSync, lstatSync: fs.lstatSync }
            let n = 0
            const none = () => {
                //上查須有終點: 查詢逾200次(本路徑僅數層)改回資料夾, 使沒有終點之實作放行並以紅案收場而非同步懸置
                if (++n > 200) {
                    return { isFile: () => false, isDirectory: () => true }
                }
                throw Object.assign(new Error('none'), { code: 'ENOENT' })
            }
            Object.assign(fs, { statSync: none, lstatSync: none })
            try {
                await expectEarly(path.join(d, 'a.mp4'), MSG_UNDER)
            }
            finally {
                Object.assign(fs, original)
            }
        })
    })

    describe('建夾與寫入(R-WRITE-01)', function() {
        it('上層不存在(兩層)者建立後寫入, 不留暫存檔, 進度末值為100', async function() {
            const d = sub()
            const dir = path.join(d, 'n1', 'n2')
            const fp = path.join(dir, 'a.mp4')
            const progs = []
            fake = installFakeFetch(okHandler)
            assert.strictEqual(await WDwloadReel(PAGE, fp, { funProg: (...a) => progs.push(a) }), 'ok')
            assert.ok(read(fp).equals(mp4))
            assert.deepStrictEqual(fs.readdirSync(dir), ['a.mp4'])
            assert.deepStrictEqual(progs.at(-1), [100, mp4.length, mp4.length])
        })

        it('回應未帶Content-Length者: 只於寫入成功後回報一次100', async function() {
            const d = sub()
            const progs = []
            fake = installFakeFetch((u) => (u === URL_VIDEO ? new Response(mp4, { status: 200 }) : respondHtml(genPage())))
            assert.strictEqual(await WDwloadReel(PAGE, path.join(d, 'a.mp4'), { funProg: (...a) => progs.push(a) }), 'ok')
            assert.deepStrictEqual(progs, [[100, mp4.length, mp4.length]])
        })

        it('上層為指向資料夾之junction: 照常寫入(含其下再建夾), 拆除後目標完好', async function() {
            const d = sub()
            const target = path.join(d, 'real')
            const jn = path.join(d, 'jn')
            fs.mkdirSync(target)
            fs.writeFileSync(path.join(target, 'keep.txt'), 'keep')
            link(target, jn)
            fake = installFakeFetch(okHandler)
            assert.strictEqual(await WDwloadReel(PAGE, path.join(jn, 'a.mp4')), 'ok')
            assert.strictEqual(await WDwloadReel(PAGE, path.join(jn, 'deep', 'b.mp4')), 'ok')
            fs.rmSync(jn, { force: true })
            assert.strictEqual(fs.existsSync(jn), false)
            assert.ok(read(path.join(target, 'a.mp4')).equals(mp4))
            assert.ok(read(path.join(target, 'deep', 'b.mp4')).equals(mp4))
            assert.strictEqual(String(read(path.join(target, 'keep.txt'))), 'keep')
            assert.deepStrictEqual(fs.readdirSync(target).sort(), ['a.mp4', 'deep', 'keep.txt'])
        })

        it('既有之檔被完整取代, 不留暫存檔', async function() {
            const d = sub()
            const fp = path.join(d, 'keep.mp4')
            fs.writeFileSync(fp, 'OLD-CONTENT')
            fake = installFakeFetch(okHandler)
            assert.strictEqual(await WDwloadReel(PAGE, fp), 'ok')
            assert.ok(read(fp).equals(mp4))
            assert.deepStrictEqual(fs.readdirSync(d), ['keep.mp4'])
        })

        it('建夾失敗(替身: mkdir拋EACCES): 以寫檔失敗reject, 不寫任何檔', async function() {
            const d = sub()
            const fp = path.join(d, 'n1', 'a.mp4')
            const original = fs.mkdirSync
            fs.mkdirSync = () => {
                throw Object.assign(new Error('denied'), { code: 'EACCES' })
            }
            try {
                await expectWriteFail(fp, ['EACCES'])
            }
            finally {
                fs.mkdirSync = original
            }
            assert.deepStrictEqual(fs.readdirSync(d), [])
        })

        it('Windows上層資料夾之名稱為保留裝置名或以點、空白結尾: 於請求前即拒, 不發任何請求, 不建立任何項目', async function() {
            if (process.platform !== 'win32') {
                this.skip() //其他平台為一般名稱
            }
            const d = sub()
            for (const n of ['CON', 'n.', 'n ']) {
                await expectEarly(path.join(d, n, 'a.mp4'), 'invalid fp: must not contain a name that is reserved on Windows or ends with a dot or space')
            }
            assert.deepStrictEqual(fs.readdirSync(d), [])
        })

        it('下載期間fp變為資料夾: 以寫檔失敗reject(err.code為EISDIR), 資料夾不受影響', async function() {
            const d = sub()
            const fp = path.join(d, 'late.mp4')
            fake = installFakeFetch((u) => {
                if (u === URL_VIDEO) {
                    fs.mkdirSync(fp)
                    return respondMp4(mp4)
                }
                return respondHtml(genPage())
            })
            const progs = []
            const err = await rejection(WDwloadReel(PAGE, fp, { funProg: (p) => progs.push(p) }))
            assert.strictEqual(err.message, MSG_WRITE)
            assert.strictEqual(err.code, 'EISDIR')
            assert.ok(!progs.includes(100))
            assert.deepStrictEqual(fs.readdirSync(fp), [])
        })

        it('下載期間fp變為真的連結(junction): 以寫檔失敗reject(err.code為EINVAL), 所指之資料夾不受影響', async function() {
            const d = sub()
            const fp = path.join(d, 'late.mp4')
            const target = path.join(d, 'real')
            fs.mkdirSync(target)
            fake = installFakeFetch((u) => {
                if (u === URL_VIDEO) {
                    link(target, fp)
                }
                return okHandler(u)
            })
            const progs = []
            const err = await rejection(WDwloadReel(PAGE, fp, { funProg: (p) => progs.push(p) }))
            assert.strictEqual(err.message, MSG_WRITE)
            assert.strictEqual(err.code, 'EINVAL')
            assert.ok(!progs.includes(100))
            assert.strictEqual(fs.lstatSync(fp).isSymbolicLink(), true)
            fs.rmSync(fp, { force: true })
            assert.deepStrictEqual(fs.readdirSync(target), [])
            assert.deepStrictEqual(fs.readdirSync(d), ['real'])
        })

        it('寫到一半即失敗: 既有之檔不被截斷, 不留暫存檔', async function() {
            const d = sub()
            const fp = path.join(d, 'keep.mp4')
            fs.writeFileSync(fp, 'OLD-CONTENT')
            const original = fs.writeFileSync
            fs.writeFileSync = (p, data, opt) => {
                if (path.resolve(String(p)).startsWith(path.resolve(d)) && data instanceof Uint8Array) {
                    original(p, data.subarray(0, 100), opt)
                    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
                }
                return original(p, data, opt)
            }
            try {
                await expectWriteFail(fp, ['ENOSPC'])
            }
            finally {
                fs.writeFileSync = original
            }
            assert.strictEqual(String(read(fp)), 'OLD-CONTENT')
            assert.deepStrictEqual(fs.readdirSync(d), ['keep.mp4'])
        })

        it('就位(改名)失敗: 既有之檔不變, 不留暫存檔', async function() {
            const d = sub()
            const fp = path.join(d, 'keep.mp4')
            fs.writeFileSync(fp, 'OLD-CONTENT')
            const original = fs.renameSync
            fs.renameSync = () => {
                throw Object.assign(new Error('busy'), { code: 'EPERM' })
            }
            try {
                await expectWriteFail(fp, ['EPERM'])
            }
            finally {
                fs.renameSync = original
            }
            assert.strictEqual(String(read(fp)), 'OLD-CONTENT')
            assert.deepStrictEqual(fs.readdirSync(d), ['keep.mp4'])
        })

        it('目標為唯讀檔(Windows): 失敗且既有之檔不變', async function() {
            if (process.platform !== 'win32') {
                this.skip()
            }
            const d = sub()
            const fp = path.join(d, 'ro.mp4')
            fs.writeFileSync(fp, 'OLD-CONTENT')
            fs.chmodSync(fp, 0o444)
            try {
                await expectWriteFail(fp, ['EPERM', 'EACCES'])
            }
            finally {
                fs.chmodSync(fp, 0o666)
            }
            assert.strictEqual(String(read(fp)), 'OLD-CONTENT')
            assert.deepStrictEqual(fs.readdirSync(d), ['ro.mp4'])
        })

        it('目標被占用(Windows, 不共用之開檔): 失敗且既有之檔不變', async function() {
            if (process.platform !== 'win32') {
                this.skip()
            }
            const d = sub()
            const fp = path.join(d, 'busy.mp4')
            fs.writeFileSync(fp, 'OLD-CONTENT')
            //UV_FS_O_EXLOCK(0x10000000): 不共用之持檔
            const h = fs.openSync(fp, fs.constants.O_RDONLY | 0x10000000)
            try {
                await expectWriteFail(fp, ['EPERM', 'EBUSY', 'EACCES'])
            }
            finally {
                fs.closeSync(h)
            }
            assert.strictEqual(String(read(fp)), 'OLD-CONTENT')
            assert.deepStrictEqual(fs.readdirSync(d), ['busy.mp4'])
        })
    })

    describe('fp為指向檔案之連結(R-WRITE-01): 寫至所指之檔(改前經連結寫入之行為)', function() {
        //withLinkStub, 使指定路徑於fs上呈現為指向target之符號連結(本機無建立檔案符號連結之權限時仍可驗路由)
        const withLinkStub = async (linkPath, target, fn, toReal = (s) => path.resolve(s)) => {
            const o = { lstatSync: fs.lstatSync, realpathSync: fs.realpathSync }
            fs.lstatSync = (p, ...a) => (p === linkPath ? { isSymbolicLink: () => true } : o.lstatSync(p, ...a))
            fs.realpathSync = (p, ...a) => (p === linkPath ? toReal(target) : o.realpathSync(p, ...a))
            try {
                await fn()
            }
            finally {
                Object.assign(fs, o)
            }
        }

        //替身世界之linkPath實為一般檔: 本案只驗路由(寫入落在realpath所回之路徑而非fp本身), 不代表真連結之保留行為
        it('路由(替身之lstat、realpath呈連結): 寫至realpath所回之路徑, 不寫在fp本身', async function() {
            const d = sub()
            const linkPath = path.join(d, 'link.mp4')
            const target = path.join(d, 'target.mp4')
            fs.writeFileSync(linkPath, 'LINK-ITSELF')
            fs.writeFileSync(target, 'OLD-CONTENT')
            fake = installFakeFetch(okHandler)
            await withLinkStub(linkPath, target, async () => {
                assert.strictEqual(await WDwloadReel(PAGE, linkPath), 'ok')
            })
            assert.ok(read(target).equals(mp4))
            assert.strictEqual(String(read(linkPath)), 'LINK-ITSELF')
        })

        //以入口時之判定為準: 入口時不是連結者, 其後變成連結即拒絕寫入, 不跟進
        it('下載期間fp才變成指向檔案之連結(替身): 以寫檔失敗reject(EINVAL), 所指之檔不變, 不回報100', async function() {
            const d = sub()
            const fp = path.join(d, 'late.mp4')
            const target = path.join(d, 'other.txt')
            fs.writeFileSync(target, 'ORIGINAL')
            const o = { lstatSync: fs.lstatSync, realpathSync: fs.realpathSync }
            const progs = []
            fake = installFakeFetch((u) => {
                if (u === URL_VIDEO) {
                    const st = { isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false }
                    //寫檔時所查看者為呼叫當下定案之絕對路徑
                    fs.lstatSync = (p, ...a) => (p === path.resolve(fp) ? st : o.lstatSync(p, ...a))
                    fs.realpathSync = (p, ...a) => (p === path.resolve(fp) ? path.resolve(target) : o.realpathSync(p, ...a))
                }
                return okHandler(u)
            })
            let err
            try {
                err = await rejection(WDwloadReel(PAGE, fp, { funProg: (p) => progs.push(p) }))
            }
            finally {
                Object.assign(fs, o)
            }
            assert.strictEqual(err.message, MSG_WRITE)
            assert.strictEqual(err.code, 'EINVAL')
            assert.ok(!progs.includes(100))
            assert.strictEqual(String(read(target)), 'ORIGINAL')
            assert.deepStrictEqual(fs.readdirSync(d), ['other.txt'])
        })

        it('入口時為連結, 下載期間改指他檔(替身): 仍寫至入口時所指之檔', async function() {
            const d = sub()
            const linkPath = path.join(d, 'link.mp4')
            const target = path.join(d, 'target.mp4')
            const other = path.join(d, 'other.txt')
            fs.writeFileSync(linkPath, 'LINK-ITSELF')
            fs.writeFileSync(target, 'OLD-CONTENT')
            fs.writeFileSync(other, 'ORIGINAL')
            await withLinkStub(linkPath, target, async () => {
                fake = installFakeFetch((u) => {
                    if (u === URL_VIDEO) {
                        const prev = fs.realpathSync
                        fs.realpathSync = (p, ...a) => (p === linkPath ? path.resolve(other) : prev(p, ...a))
                    }
                    return okHandler(u)
                })
                assert.strictEqual(await WDwloadReel(PAGE, linkPath), 'ok')
            })
            assert.ok(read(target).equals(mp4))
            assert.strictEqual(String(read(other)), 'ORIGINAL')
        })

        //連結所指之實際路徑須通過同一檢測, 於任何請求之前拒絕
        const badReals = [
            ['以反斜線結尾', (d) => `${path.join(path.resolve(d), 'real.mp4')}\\`, MSG_PATH],
            ['最末段以點結尾', (d) => path.join(path.resolve(d), 'real.mp4.'), MSG_PATH],
            ['為資料夾', (d) => path.resolve(d), MSG_KIND],
        ]
        for (const [name, getReal, msg] of badReals) {
            it(`連結之實際路徑${name}(替身): 於請求前即拒, 不寫任何檔`, async function() {
                const d = sub()
                const linkPath = path.join(d, 'link.mp4')
                fs.writeFileSync(linkPath, 'LINK-ITSELF')
                await withLinkStub(linkPath, getReal(d), () => expectEarly(linkPath, msg), (s) => s)
                assert.strictEqual(String(read(linkPath)), 'LINK-ITSELF')
                assert.deepStrictEqual(fs.readdirSync(d), ['link.mp4'])
            })
        }

        it('連結之實際路徑取不到(替身: realpath拋EACCES): 於請求前即拒', async function() {
            const d = sub()
            const linkPath = path.join(d, 'link.mp4')
            fs.writeFileSync(linkPath, 'LINK-ITSELF')
            await withLinkStub(linkPath, '', () => expectEarly(linkPath, MSG_KIND), () => {
                throw Object.assign(new Error('denied'), { code: 'EACCES' })
            })
            assert.strictEqual(String(read(linkPath)), 'LINK-ITSELF')
        })

        it('真符號連結(無建立權限之環境略過): 寫經連結至所指之檔, 連結仍在', async function() {
            const d = sub()
            const target = path.join(d, 'target.mp4')
            const linkPath = path.join(d, 'link.mp4')
            fs.writeFileSync(target, 'OLD-CONTENT')
            try {
                fs.symlinkSync(path.resolve(target), linkPath, 'file')
            }
            catch (err) {
                if (err.code === 'EPERM') {
                    this.skip()
                }
                throw err
            }
            fake = installFakeFetch(okHandler)
            assert.strictEqual(await WDwloadReel(PAGE, linkPath), 'ok')
            assert.ok(read(target).equals(mp4))
            assert.strictEqual(fs.lstatSync(linkPath).isSymbolicLink(), true)
        })
    })

})
