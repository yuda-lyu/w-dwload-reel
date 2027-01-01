import path from 'path'
import isestr from 'wsemi/src/isestr.mjs'


//reFullWin, Windows之完整路徑: 磁碟代號加分隔字元, 或以兩個分隔字元起首(UNC、\\?\); 'C:a'與'\a'仍依目前資料夾或目前磁碟, 須轉換
let reFullWin = /^(?:[A-Za-z]:[\\/]|[\\/]{2})/


//toAbsPath, 寫出路徑於呼叫當下定案為絕對路徑: 其後於等待中切換工作目錄者, 不影響所指之項目
//  非有效字串原樣回傳(空字串經path.resolve即為工作目錄); 取不到工作目錄者亦原樣回傳, 由其後之寫檔回報
//  Windows之尾端分隔字元指定該項須為資料夾, path.resolve會消去之而使原本拒收者成為可寫, 故原樣回傳
//  posix之'..'由檔案系統解析(連結之後之'..'為所指處之上層), 故只接於工作目錄之後而不以字面消去
let toAbsPath = (fp, p = path) => {
    if (!isestr(fp)) {
        return fp
    }
    try {
        if (p.sep === '\\') {
            return reFullWin.test(fp) || /[\\/]$/.test(fp) ? fp : p.resolve(fp)
        }
        if (p.isAbsolute(fp)) {
            return fp
        }
        let c = process.cwd()
        return c.endsWith('/') ? `${c}${fp}` : `${c}/${fp}`
    }
    catch (err) {
        return fp
    }
}


export default toAbsPath
