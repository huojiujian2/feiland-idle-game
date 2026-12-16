// 平台请求适配 · fetch → wx.request（Promise 化）
// 行为与 Web 端 client/src/api.js 的 request 保持一致：
//   - 自动附带 Authorization: Bearer <token>
//   - 401 → 清除本地认证信息 + 触发统一回调（由应用入口注册）
//   - 网络异常 / 非 2xx / 响应格式异常 → 返回 { success:false, ... }，不抛异常
// 唯一差异：传输实现从 fetch 换成 wx.request，基址来自 platform/config.js。

import { API_BASE, REQUEST_TIMEOUT, STORAGE_KEYS } from './config.js'
import { getItem, removeItem } from './storage.js'

installUrlSearchParamsPolyfill()

// 全局 401 回调（由应用入口通过 api.setUnauthorizedHandler 注册）
let unauthorizedHandler = null

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null
}

export function request(url, options = {}) {
  const opts = options || {}
  const header = {
    'Content-Type': 'application/json',
    ...(opts.headers || {})
  }
  const token = getItem(STORAGE_KEYS.token)
  if (token) header.Authorization = `Bearer ${token}`

  return new Promise((resolve) => {
    if (typeof wx === 'undefined' || typeof wx.request !== 'function') {
      resolve({ success: false, message: '网络异常：当前环境不支持 wx.request' })
      return
    }
    wx.request({
      url: API_BASE + url,
      method: (opts.method || 'GET').toUpperCase(),
      header,
      data: opts.body,
      timeout: opts.timeout || REQUEST_TIMEOUT,
      success(res) {
        resolve(handleResponse(url, res || {}))
      },
      fail(err) {
        console.warn('[api] 网络异常:', url, err && err.errMsg)
        resolve({ success: false, message: '网络异常：无法连接服务器，请确认后端已启动' })
      }
    })
  })
}

function handleResponse(url, res) {
  const statusCode = res.statusCode
  let data = res.data
  // wx.request 通常已按 Content-Type 解析 JSON；纯文本时兜底解析一次
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch (_) { data = null }
  }

  // 401 → token 无效/过期 → 清掉 + 回调
  if (statusCode === 401) {
    clearAuth()
    try { if (unauthorizedHandler) unauthorizedHandler() } catch (_) {}
    return { success: false, message: (data && data.message) || '未登录或登录已过期' }
  }

  if (statusCode < 200 || statusCode >= 300) {
    if (statusCode >= 500) {
      console.error('[api] 服务端错误:', url, statusCode, data && data.message)
    }
    // 保留 status 码：客户端需要区分 409/410 等「请求已处理」状态
    return {
      success: false,
      status: statusCode,
      message: (data && data.message) || `请求失败 (${statusCode})`
    }
  }

  if (!data || typeof data.success === 'undefined') {
    console.warn('[api] 响应格式异常:', url, data)
    return { success: false, message: '服务器响应格式异常' }
  }
  return data
}

function clearAuth() {
  try { removeItem(STORAGE_KEYS.token) } catch (_) {}
  try { removeItem(STORAGE_KEYS.username) } catch (_) {}
}

// 运行时补丁：client/src/api.js 的 getGuilds 使用浏览器 URLSearchParams，
// 小游戏 JSCore 环境不保证提供该 API。这里在缺失时注入最小实现，
// 从而保证 api.js 可以与 Web 端保持逐字一致（不改业务代码）。
function installUrlSearchParamsPolyfill() {
  const root = typeof GameGlobal !== 'undefined'
    ? GameGlobal
    : (typeof globalThis !== 'undefined' ? globalThis : null)
  if (!root || typeof root.URLSearchParams !== 'undefined') return

  const encode = (s) => encodeURIComponent(String(s)).replace(/%20/g, '+')
  const decode = (s) => {
    try { return decodeURIComponent(String(s).replace(/\+/g, ' ')) } catch (_) { return String(s) }
  }

  class MiniURLSearchParams {
    constructor(init) {
      this._map = new Map()
      if (typeof init === 'string') {
        const text = init.replace(/^\?/, '')
        if (text) {
          text.split('&').forEach((pair) => {
            if (!pair) return
            const idx = pair.indexOf('=')
            const key = idx === -1 ? pair : pair.slice(0, idx)
            const value = idx === -1 ? '' : pair.slice(idx + 1)
            this.append(decode(key), decode(value))
          })
        }
      } else if (init && typeof init === 'object') {
        Object.keys(init).forEach((key) => this.append(key, init[key]))
      }
    }
    append(key, value) {
      const k = String(key)
      const list = this._map.get(k) || []
      list.push(String(value))
      this._map.set(k, list)
      return this
    }
    set(key, value) {
      this._map.set(String(key), [String(value)])
      return this
    }
    get(key) {
      const list = this._map.get(String(key))
      return list ? list[0] : null
    }
    getAll(key) {
      return (this._map.get(String(key)) || []).slice()
    }
    has(key) {
      return this._map.has(String(key))
    }
    delete(key) {
      this._map.delete(String(key))
    }
    forEach(fn) {
      this._map.forEach((list, key) => list.forEach((value) => fn(value, key, this)))
    }
    toString() {
      const parts = []
      this._map.forEach((list, key) => {
        list.forEach((value) => parts.push(`${encode(key)}=${encode(value)}`))
      })
      return parts.join('&')
    }
  }

  root.URLSearchParams = MiniURLSearchParams
  if (typeof globalThis !== 'undefined' && globalThis !== root) {
    globalThis.URLSearchParams = MiniURLSearchParams
  }
}
