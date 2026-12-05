//斷網守門: 測試期間只准連本機回送位址, 其餘連線即拒絕並記錄(拒絕後測試仍須斷言violations為空)
//攔net.Socket.prototype.connect, 涵蓋net.connect與tls.connect(TLSSocket繼承之)
import net from 'net'


const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost'])


function installNetGuard() {
    const violations = []
    const original = net.Socket.prototype.connect

    net.Socket.prototype.connect = function(...args) {
        //參數形態: (options[, cb])、(port[, host][, cb])、(path[, cb]); net內部亦以陣列形式傳入[options, cb]
        let first = Array.isArray(args[0]) ? args[0][0] : args[0]
        let host = null
        if (first !== null && typeof first === 'object') {
            host = first.path ? 'localhost' : (first.host || 'localhost')
        }
        else if (typeof first === 'number') {
            host = typeof args[1] === 'string' ? args[1] : 'localhost'
        }
        else {
            host = 'localhost'
        }
        if (!LOOPBACK.has(host)) {
            violations.push(host)
            throw new Error('netGuard: non-loopback connection refused')
        }
        return original.apply(this, args)
    }

    return {
        violations,
        restore() {
            net.Socket.prototype.connect = original
        },
    }
}


export default installNetGuard
