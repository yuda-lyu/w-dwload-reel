# w-dwload-reel
A download tool for fb reel.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-dwload-reel.svg?style=flat)](https://npmjs.org/package/w-dwload-reel) 
[![license](https://img.shields.io/npm/l/w-dwload-reel.svg?style=flat)](https://npmjs.org/package/w-dwload-reel) 
[![npm download](https://img.shields.io/npm/dt/w-dwload-reel.svg)](https://npmjs.org/package/w-dwload-reel) 
[![npm download](https://img.shields.io/npm/dm/w-dwload-reel.svg)](https://npmjs.org/package/w-dwload-reel) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-dwload-reel.svg)](https://www.jsdelivr.com/package/npm/w-dwload-reel)

## 定位

下載Facebook Reel影片為mp4之工具

## 何時用 / 不適用

- 適用:給 Facebook Reel 網址(`facebook.com`、`fb.watch`),下載 mp4 到本機指定位置(有 HD 版優先)
- 適用:須登入才看得到之頁面,以 `opt.cookie` 提供自己的 cookie
- 適用:需要下載進度回呼
- 不適用:YouTube、Bilibili 等其他網站之影音與串流,請用 w-dwload-dlp
- 不適用:一般檔案之下載,請用 w-dwload-file
- 不適用:已刪除、無權限觀看或頁面格式改版而取不到影片位址者(會 reject)

## API 一覽
<!-- wpt:api:start -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WDwloadReel | url, fp, [opt], [opt.funProg], [opt.cookie], [opt.signal], [opt.debug], [opt.funLog] | 下載Facebook Reel為mp4檔案至本機指定位置 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-dwload-reel
```

#### Example:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-dwload-reel/blob/master/g.mjs)]
```alias
import fs from 'fs'
import WDwloadReel from './src/WDwloadReel.mjs'

async function test() {

    //url
    let url = `https://www.facebook.com/reel/3403300299820247`

    //fp
    let fp = './abc.mp4'

    //funProg
    let funProg = (prog, nn, na) => {
        console.log('prog', `${prog.toFixed(2)}%`, nn, na)
    }

    //WDwloadReel, cookie由呼叫端自行提供(例如讀環境變數), 勿寫入原始碼或版控
    await WDwloadReel(url, fp, {
        funProg,
        cookie: process.env.FB_COOKIE,
    })

    //len
    let len = fs.statSync(fp).size
    console.log('len', len)

    console.log('done:', fp)
}
test()
    .catch((err) => {
        console.log('catch', err)
    })
// prog 0.19% 16384 8468825
// prog 1.15% 98304 8468825
// ...
// prog 99.00% 8468825 8468825
// prog 100.00% 8468825 8468825
// len 8468825
// done: ./abc.mp4
```

## 用法


前置條件:可連網至 Facebook,且該 Reel 看得到(須登入者另給 cookie).

存檔路徑 `fp`:上層資料夾不存在會自動建立,以原子寫入就位.相對路徑依呼叫當下之工作目錄,下載期間切換工作目錄不影響寫到哪裡.以下分兩類:

| 何時失敗 | 情形 | reject 值 |
|---|---|---|
| 任何網路請求之前 | `fp` 非字串、空字串 | `invalid fp: must be a non-empty string` |
| 任何網路請求之前 | 含 NUL | `invalid fp: must not contain a NUL character` |
| 任何網路請求之前 | 純空白 | `invalid fp: must be a non-blank string` |
| 任何網路請求之前 | 任一段為純空白(如 `out/ /a.mp4`) | `invalid fp: must not contain a blank path segment` |
| 任何網路請求之前 | 以分隔字元結尾、`.`、`..`、根;最末段不是合法之單一檔名(各平台一律套 Windows 規則) | `invalid fp: must be a file path` |
| 任何網路請求之前 | 於 Windows,任一段為保留裝置名(如 `CON`、`NUL`)或以點、空白結尾 | `invalid fp: must not contain a name that is reserved on Windows or ends with a dot or space` |
| 任何網路請求之前 | 最末段檔名超過 255(Windows 以 UTF-16 碼元計,其他平台以 UTF-8 位元組計) | `invalid fp: file name too long` |
| 任何網路請求之前 | 既存之項目不是一般檔:資料夾、指向資料夾之連結、懸空之連結、連結循環、FIFO、裝置檔、socket;以及讀不到狀態者(權限不足、被系統占用、整段路徑超過系統上限等,不存在除外) | `invalid fp: must be a file or not exist` |
| 任何網路請求之前 | 最近之既存上層不是資料夾:上層為檔案(含間接)、懸空之連結或連結循環、讀不到狀態,或整條路徑無任何既存項目(如不存在之磁碟) | `invalid fp: must be under a folder` |
| 下載完成後之寫入步驟 | 上層各段之名稱非法或過長、無寫入權限、唯讀(Windows)或被占用之目標、磁碟滿、下載期間路徑之種類改變 | `Error('write mp4 fail')` |

寫入步驟之失敗不會留下寫一半之目標檔,既有之檔內容不變.`err.code` 為系統錯誤碼;下載期間路徑變為資料夾者為 `EISDIR`,變為連結者為 `EINVAL`(連結所指之檔不變).

呼叫時 `fp` 為指向既存檔之連結者,影片寫至其所指之檔;該檔之實際路徑須通過上表同一套檢測,不合者亦於請求之前以同一訊息拒絕.

影片之檢核:收到前 256 位元組時判定檔首之 `ftyp` 品牌,不合者停止下載並 reject `downloaded but not valid mp4 (first 16 bytes: …)`,不寫檔.影片類之品牌(`isom`、`iso2`～`iso9`、`mp41`、`mp42`、`avc1`、`dash`、`M4V ` 等)與不明品牌收;圖片與圖片序列(`heic`、`mif1`、`avif` 等)、JPEG 2000 系、純音訊(`M4A ` 等)拒.成功而沒有本體之回應(204、205)reject `video response has no body`.

進度回呼 `opt.funProg(prog, nn, na)`:中段之 `prog` 為已下載量/總量 × 99(至多 99),寫入成功後固定以 `(100, 實際位元組數, 實際位元組數)` 回報.回應沒有 `Content-Length`,或其值不是純十進位數字者,只有最後一次.`funProg` 只供觀察,不影響下載:其拋錯或回傳之 Promise 被拒時,下載與其後之回報照常,成功時仍 resolve `'ok'`;每次下載只以 `console.log` 印出第 1 次之失敗(固定訊息,附遮蔽後之原錯誤).因此不能以拋錯中止下載,取消請用 `opt.signal`.

取消下載 `opt.signal`(`AbortSignal`):寫檔之前中止即取消,停止請求並釋放連線、不再回報進度、不寫檔且既有之檔不變,reject 值為 `signal.reason`(原值;`abort()` 未給者為名稱 `AbortError` 之錯誤).呼叫時已中止者不發任何請求;寫檔之後才中止者不影響結果.同一 signal 上較早註冊之監聽若以 `stopImmediatePropagation` 攔下 `abort` 事件,本套件改於下一次收到資料時察覺(至遲於寫檔前),其結果相同;惟伺服器遲遲不回應時,要等到它回應才結束.同一 signal 可供多次下載共用.給了而非 `AbortSignal` 者於任何請求之前 reject `invalid opt.signal: must be an AbortSignal`.

```js
let ac = new AbortController()
let timer = setTimeout(() => ac.abort(), 60000) //逾1分鐘即取消
await WDwloadReel(url, './abc.mp4', { signal: ac.signal })
    .finally(() => clearTimeout(timer))
```

網址之憑證:本次請求過之網址(Reel 頁、轉址途中、影片網址)之查詢參數值與 `opt.cookie` 之值,於外來錯誤(網路錯誤、串流錯誤、伺服器之狀態文字、`funProg` 拋出而印出者)之訊息內以 `***` 取代(長度 4 字元以上者).查詢參數值為 `true`、`false`、`null` 者不取代;cookie 之值沒有此例外.查詢值含 `@` 或 `;` 者,其片段(如參數名、網域)亦可能一併被遮;片段恰為 `true`、`false`、`null` 者(如 `?x=ab;true`)該字亦被取代.

已知限制:

* 寫入失敗之清理為盡力而為:暫存檔清不掉或行程中途被終止時,目標資料夾可能殘留 `*.tmp`.
* 上層資料夾不存在時先建立再寫入;其後寫入失敗者,新建之空資料夾不移除.
* 回應之 `Content-Length` 小於實際大小時,中段進度會提早到達 99 而不再回報,其 `na` 為該標頭之值;最後一次為實際大小.
* 真實之檔案符號連結(寫經連結、連結保留)與 FIFO、裝置檔之行為未在本機實測,僅以替身驗證.

改寫自 `src/WDwloadReel.mjs` 之範例:

```js
import WDwloadReel from 'w-dwload-reel'

async function test() {

    await WDwloadReel('https://www.facebook.com/reel/3403300299820247', './abc.mp4', {
        funProg: (prog, nn, na) => console.log('prog', `${prog.toFixed(2)}%`, nn, na),
        cookie: process.env.FB_COOKIE, //需要登入狀態時才提供, 勿寫入原始碼或版控
    })

    console.log('done')
}
test()
    .catch((err) => {
        console.log('catch', err)
    })
```

## Breaking changes
Applies to releases after `1.0.99`.

* **A relative `fp` is resolved against the working directory at the time of the call**, so `process.chdir` during the download no longer changes where the video is written (before: the working directory at the time of writing, after the whole download). The return value and error messages are unchanged.
* **An abort whose event was intercepted now cancels the download.** If an earlier listener on your `signal` called `stopImmediatePropagation`, the download notices the abort when it next receives data (at the latest before writing) and rejects with `signal.reason` (before: it finished and wrote the file).
* **An unknown HTML entity name that starts with a legacy one is kept as written** when the video URL is decoded: `&notarealentity;`, `&copyx;` and `&ampx;` stay as they are (before: they became `¬arealentity;`, `©x;` and `&x;`).

Applies to releases after `1.0.98`.

* **The last pattern for the SD URL (a field named `"src"`) takes the whole value of the field**, decoded, like the other patterns: a URL written with escaped slashes (`https:\/\/…`) is found, a URL that contains another URL in its query string is used in full, and a value such as `blob:https://…` is not an `http` or `https` URL and is skipped. The first `"src"` in the page whose value is an `http` or `https` URL is used. Scripts and images also use this name, so a page without a video URL can end with `downloaded but not valid mp4 (first 16 bytes: …)` as well as with `no video url found in page`. If you match one of these strings, match both.
* **The printed `funProg` error masks values of 4 characters or more only**, like every other error value from outside the package. Shorter cookie values and query parameter values are printed as they are.

Applies to releases after `1.0.96`.

* **`funProg` no longer affects the download.** Whatever it throws, and a promise it returns that is rejected, is caught: the download goes on, `funProg` keeps being called, and a download that succeeds resolves with `'ok'`. The first failure of each download is printed once with `console.log` (a fixed message followed by the error with secrets masked). Before: an exception stopped the download or, at the final 100, rejected the call although the file had been saved, and a rejected promise was an unhandled rejection. **If you threw from `funProg` to stop a download, that no longer works**; cancel it with `opt.signal` instead.
* **`fp` that becomes a link during the download is refused.** The call rejects with `Error('write mp4 fail')` and `err.code` `EINVAL`, as documented (before: the video was written to the file the link points to). An `fp` that is a link to an existing file when the function is called is still written through; that target is now fixed at the time of the call.
* **The target of a link is checked before any request.** If `fp` is a link to an existing file, the real path of that file must pass the same checks as `fp`, with the same messages (before: `Error('write mp4 fail')` without a code after the whole download). The Windows naming rules for the last segment apply to it on every platform: on other systems, a target such as `a:b.mp4` was written before and is refused now. Rename the target or pass a path without a link.
* **What counts as mp4:** the brands of the `ftyp` box decide. Video brands (such as `iso4`, `dash` or `M4V `) and unknown brands are accepted now; images, JPEG 2000 and audio-only files are refused, and bytes that only match after dropping their highest bit are no longer taken for mp4. The check runs on the first 256 bytes, so a response that is not mp4 is no longer downloaded to the end.
* **Choice of the video URL:** the patterns are tried in order and the first one that decodes to an `http` or `https` URL is used, HD first, then SD. Empty or undecodable fields are skipped, JavaScript escapes (`\x26`, `\'`) and numeric HTML entities (`&#x26;`) are decoded, and tabs and line breaks inside the URL are removed. A page that only has an HD URL now works. When nothing usable is found, the call rejects with `no video url found in page` (before: a native `SyntaxError`, or `fetch mp4 fail: …` for a relative URL). If you matched those errors, match this string instead.
* **`funProg` numbers:** the final call is always `(100, nn, nn)` with the actual size in bytes. `Content-Length` is used only when it is written in decimal digits; otherwise only the final call is made. `prog` does not exceed 99 before the final call.
* **A video response without a body (204, 205)** rejects with `video response has no body` (before: a native `TypeError`).
* **A redirect whose body cannot be cancelled** is followed (before: the call rejected with that error).

Applies to the release after `1.0.93` (`wsemi` 1.9.128).

* **`Error('write mp4 fail')` has a code when the kind of `fp` changed during the download**: `err.code` is `EISDIR` when it became a folder and `EINVAL` when it became a link (before: `undefined`).
* **On Windows, parent folders with a reserved or trimmed name are refused.** If a parent folder in `fp` is a reserved device name (such as `CON` or `NUL`) or ends with a dot or a space, the call rejects with the string `invalid fp: must not contain a name that is reserved on Windows or ends with a dot or space` before any request, and creates nothing (before: the video was written, to a folder that most programs cannot open or delete).

Applies to releases after `1.0.74`.

* **No cookie is built into the package.** If Facebook requires a logged-in session for a reel, pass your own cookie header string as `opt.cookie` (for example from an environment variable; do not put it in source code or version control). It is attached only to page requests whose host is `facebook.com` or one of its subdomains — never to `fb.watch`, the video file URL or any other host. A given but invalid value (not a non-empty string of printable ASCII characters) is rejected before any request with `invalid opt.cookie: must be a non-empty string of printable ASCII characters`.
* **`url` is checked strictly.** It must be an `https` URL whose host is `facebook.com` or `fb.watch` (or a subdomain of them), without user name or password. Anything else is rejected before any request with `invalid url: must be a https url of facebook.com or fb.watch`.
* **Redirects of the page request are followed hop by hop** (up to 20). A redirect to a target that does not pass the same `url` check is rejected.
* **`opt` must be a plain object** (`undefined` and `null` mean not given); otherwise the call is rejected with `invalid opt: must be a readable object`.
* **`fp` is checked before any request.** It must be a non-blank string that names a writable file: no trailing path separator, not `.`, `..` or a root, and a single valid file name as the last segment (the Windows naming rules apply on every platform, so names containing `<>:"|?*`, ending in a dot or a space, or reserved device names are refused). The last segment may be at most 255 long (UTF-16 code units on Windows, UTF-8 bytes elsewhere). An existing entry must be a regular file (folders, links to folders, dangling links, link loops, FIFOs, device files, sockets and entries whose status cannot be read are refused), and if nothing exists there, its nearest existing parent must be a folder. Rejection messages are `invalid fp: must be a non-empty string`, `invalid fp: must be a non-blank string`, `invalid fp: must not contain a blank path segment`, `invalid fp: must not contain a NUL character`, `invalid fp: must be a file path`, `invalid fp: file name too long`, `invalid fp: must be a file or not exist` and `invalid fp: must be under a folder` (before: `fp is not a string`, or a file system error after the whole video had been downloaded).
* **The video is written atomically** (temporary file in the same folder, then rename). A failed write now rejects with `Error('write mp4 fail')` instead of the native file system error; `err.code` holds the system error code when there is one and is `undefined` otherwise. The previous file is never left half written. Missing parent folders are still created, and a parent that is a junction or link to a folder still works.
* **Side effects of replacing an existing file:** it becomes a new file (its permissions and ACL are not kept, other hard links keep the old content, and on POSIX a read-only file is replaced). If `fp` is a symbolic link to an existing file, the video is written to that file.
* **Error values from outside the package are masked.** The values of all query parameters of every requested URL, and the values in `opt.cookie`, are replaced with `***` in network errors, stream errors and server status texts (values of 4 characters or more; query parameter values that are `true`, `false` or `null` are not replaced, cookie values are). Fragments of a query value that contains `@` or `;` may be masked too (including a fragment that is exactly `true`, `false` or `null`). A value with nothing to mask is passed through unchanged, unless it holds a shared connection resource such as an `http.Agent` or a socket, in which case a copy is returned with that resource shown as `[Object]`.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-dwload-reel/global.html).
