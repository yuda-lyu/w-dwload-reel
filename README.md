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
| WDwloadReel | url, fp, [opt], [opt.funProg], [opt.cookie] | 下載Facebook Reel為mp4檔案至本機指定位置 |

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
        clean: true, //單一程序執行時, 事先清除之前暫存檔, 減少浪費硬碟空間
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
// prog 0.49% 1 99
// prog 5.05% 4 99
// ...
// prog 99.00% 98 99
// prog 100.00% 99 99
// len 8468825
// done: ./abc.mp4
```

## 用法


前置條件:可連網至 Facebook,且該 Reel 看得到(須登入者另給 cookie).改寫自 `src/WDwloadReel.mjs` 之範例:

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
Applies to releases after `1.0.74`.

* **No cookie is built into the package.** If Facebook requires a logged-in session for a reel, pass your own cookie header string as `opt.cookie` (for example from an environment variable; do not put it in source code or version control). It is attached only to page requests whose host is `facebook.com` or one of its subdomains — never to `fb.watch`, the video file URL or any other host. A given but invalid value (not a non-empty string of printable ASCII characters) is rejected before any request with `invalid opt.cookie: must be a non-empty string of printable ASCII characters`.
* **`url` is checked strictly.** It must be an `https` URL whose host is `facebook.com` or `fb.watch` (or a subdomain of them), without user name or password. Anything else is rejected before any request with `invalid url: must be a https url of facebook.com or fb.watch`.
* **Redirects of the page request are followed hop by hop** (up to 20). A redirect to a target that does not pass the same `url` check is rejected.
* **`opt` must be a plain object** (`undefined` and `null` mean not given); otherwise the call is rejected with `invalid opt: must be a readable object`.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-dwload-reel/global.html).
