//子行程: 於甲夾呼叫WDwloadReel後立即切換工作目錄至乙夾(工作目錄為行程層級之狀態, 不在測試行程內切換); fetch以替身供應, 不連網
//用法: node lateChdirChild.mjs <甲夾> <乙夾> <案名>; 結果以JSON印於標準輸出
import path from 'path'
import WDwloadReel from '../../src/WDwloadReel.mjs'
import installNetGuard from './netGuard.mjs'
import { URL_VIDEO, genPage, genMp4, installFakeFetch, respondHtml, respondMp4 } from './fixtures.mjs'


let [fdA, fdB, name] = process.argv.slice(2)


let jobs = {
    'rel': () => 'out.mp4',
    'dot': () => './out.mp4',
    'new-folder': () => 'new/out.mp4',
    'abs': () => path.join(fdA, 'out.mp4'),
}


let net = installNetGuard()
installFakeFetch((u) => (u === URL_VIDEO ? respondMp4(genMp4(4096)) : respondHtml(genPage())))


process.chdir(fdA)
let pm = WDwloadReel('https://www.facebook.com/reel/1', jobs[name]())
process.chdir(fdB) //呼叫後立即切換, 其間沒有任何等待
let r = await pm.then((v) => ({ ok: v }), (err) => ({ err: String(err?.message ?? err) }))
process.stdout.write(JSON.stringify({ ...r, violations: net.violations }))
