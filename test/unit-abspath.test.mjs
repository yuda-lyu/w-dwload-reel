import assert from 'assert/strict'
import path from 'path'
import toAbsPath from '../src/toAbsPath.mjs'


//需求(帳本R-IO-02): 寫出路徑於呼叫當下定案為絕對路徑, 指向之項目與作業系統解析原字串者相同
//posix語意以注入path.posix與替換process.cwd驗, 不依執行平台
describe('unit-abspath', function() {

    //withCwd, 以指定之工作目錄(或拋錯)執行fn, 只替換process.cwd而不切換目錄
    let withCwd = (cwd, fn) => {
        let org = process.cwd
        process.cwd = () => {
            if (cwd === null) {
                throw new Error('ENOENT: uv_cwd')
            }
            return cwd
        }
        try {
            return fn()
        }
        finally {
            process.cwd = org
        }
    }

    it('非有效字串原樣回傳, 不視為工作目錄', function() {
        assert.strictEqual(toAbsPath(''), '')
        assert.strictEqual(toAbsPath(undefined), undefined)
        assert.strictEqual(toAbsPath(null), null)
        assert.strictEqual(toAbsPath(123), 123)
    })

    it('win32: 相對、磁碟相對與只帶根分隔字元者依當時工作目錄轉換, 完整路徑原樣', function() {
        //用少見之磁碟代號: 磁碟相對者先看各磁碟之目前資料夾(環境變數=Q:), 無者才用工作目錄
        let f = (fp) => withCwd('Q:\\work', () => toAbsPath(fp, path.win32))
        assert.strictEqual(f('a.png'), 'Q:\\work\\a.png')
        assert.strictEqual(f('./s/a.png'), 'Q:\\work\\s\\a.png')
        assert.strictEqual(f('Q:a.png'), 'Q:\\work\\a.png')
        assert.strictEqual(f('\\a.png'), 'Q:\\a.png')
        assert.strictEqual(f('/a.png'), 'Q:\\a.png')
        assert.strictEqual(f('E:\\x\\..\\a.png'), 'E:\\x\\..\\a.png')
        assert.strictEqual(f('e:/x/./a.png'), 'e:/x/./a.png')
        assert.strictEqual(f('\\\\host\\share\\a.png'), '\\\\host\\share\\a.png')
        assert.strictEqual(f('//host/share/a.png'), '//host/share/a.png')
    })

    it('win32: 尾端分隔字元者原樣, 不因轉換而消去', function() {
        let f = (fp) => withCwd('D:\\work', () => toAbsPath(fp, path.win32))
        assert.strictEqual(f('a.png/'), 'a.png/')
        assert.strictEqual(f('a.png\\'), 'a.png\\')
    })

    it('posix: 相對者只接於工作目錄之後, ".."與尾端分隔字元保留', function() {
        let f = (fp, cwd = '/work') => withCwd(cwd, () => toAbsPath(fp, path.posix))
        assert.strictEqual(f('a.png'), '/work/a.png')
        assert.strictEqual(f('link/../a.png'), '/work/link/../a.png')
        assert.strictEqual(f('a.png/'), '/work/a.png/')
        assert.strictEqual(f('a.png\\'), '/work/a.png\\')
        assert.strictEqual(f('a.png', '/'), '/a.png')
        assert.strictEqual(f('/x/../a.png'), '/x/../a.png')
    })

    it('取不到工作目錄時原樣回傳, 不拋錯', function() {
        assert.strictEqual(withCwd(null, () => toAbsPath('a.png', path.win32)), 'a.png')
        assert.strictEqual(withCwd(null, () => toAbsPath('a.png', path.posix)), 'a.png')
    })

    it('未給path者用執行平台之path', function() {
        assert.strictEqual(toAbsPath('a.png'), path.resolve('a.png'))
    })

})
