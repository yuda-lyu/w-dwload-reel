//寫死憑證之掃描(帳本R-CRED-01): 以cookie鍵名之寫死樣式比對, 不比對任何特定值; 回報只含檔、行號與樣式名, 不回顯內容
//命令列: node test/tools/credentialScan.mjs <檔或夾>...  (有命中則離開碼1)
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'


const KEY = '(?:c_user|xs|fr|datr|sb|_fbp|spin|wd)'


const PATTERNS = {
    //把含'='之字面值指定給cookie(物件屬性、中括號存取、set/append; 含JSON跳脫之引號)
    headerLiteral: /cookie\\?["'`]?\]?\s*(?:[:=]|,)\s*\\?(["'`])(?:(?!\1)[^\n])*=/i,
    //字串字面值(引號起首, 其後只有k=v;串)內含兩組以上Facebook之cookie鍵; 要求引號起首以免壓縮碼之短識別字誤中
    keyPairs: new RegExp(`["'\`](?:\\s*[\\w.%-]+=[^"'\`\\n;(){}]*;)*\\s*${KEY}=[^;"'\`\\n(){}]*;\\s*${KEY}=`),
    //單一鍵之真實值格式
    realValue: /\b(?:c_user=\d{6,}|xs=\d+(?:%3A|:)[A-Za-z0-9_-]{6,}|(?:datr|sb)=[A-Za-z0-9_-]{20,}|fr=[A-Za-z0-9_-]{2,}\.AW[A-Za-z0-9_-]{4,}|_fbp=fb\.\d\.\d{6,})/,
}


const SKIP_DIR = new Set(['node_modules', '.git', '_tmp'])
const SKIP_EXT = /\.(woff2?|ttf|eot|png|jpe?g|gif|ico|mp4)$/i


//listFiles, 列出檔案(檔直接回傳, 夾遞迴走訪)
function listFiles(p) {
    if (!fs.statSync(p).isDirectory()) {
        return [p]
    }
    let out = []
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
        if (e.isDirectory() && SKIP_DIR.has(e.name)) {
            continue
        }
        out.push(...listFiles(path.join(p, e.name)))
    }
    return out
}


//scanText, 回傳[{ line, pattern }]
function scanText(text, names = Object.keys(PATTERNS)) {
    let hits = []
    text.split('\n').forEach((line, i) => {
        for (const n of names) {
            if (PATTERNS[n].test(line)) {
                hits.push({ line: i + 1, pattern: n })
            }
        }
    })
    return hits
}


//scanPath, 回傳{ files, hits: [{ file, line, pattern }] }
function scanPath(p, names) {
    let files = listFiles(p).filter((f) => !SKIP_EXT.test(f))
    let hits = []
    for (const f of files) {
        for (const h of scanText(fs.readFileSync(f, 'utf8'), names)) {
            hits.push({ file: f.split(path.sep).join('/'), ...h })
        }
    }
    return { files, hits }
}


//命令列
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    let nFiles = 0
    let all = []
    for (const p of process.argv.slice(2)) {
        const r = scanPath(p)
        nFiles += r.files.length
        all.push(...r.hits)
    }
    for (const h of all) {
        console.log(`${h.file}:${h.line} [${h.pattern}]`)
    }
    console.log(`scanned files: ${nFiles}; hits: ${all.length}`)
    process.exitCode = all.length === 0 && nFiles > 0 ? 0 : 1
}


export { PATTERNS, listFiles, scanText, scanPath }
