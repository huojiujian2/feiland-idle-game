// 平台配置 · 微信小游戏端
// 本文件是小游戏侧唯一的域名/超时/存储 key 配置源。
//
// ⚠️⚠️ 上线前必须替换的位置：下方 API_ORIGIN ⚠️⚠️
//   1. 必须是 https 协议；
//   2. 不能带端口（微信小游戏 request 合法域名要求 443 默认端口）；
//   3. 域名必须已完成 ICP 备案，并在「微信公众平台 → 开发 → 开发设置 → 服务器域名」
//      中登记为 request 合法域名。
//   示例：export const API_ORIGIN = 'https://game-api.your-domain.com'

export const API_ORIGIN = 'https://api.example.com' // TODO(M0): 替换为已备案的正式域名

// 开发期直连本机后端（端口约定：后端固定 3001，不可改动）。
// 仅在 envVersion === 'develop'（开发者工具 / 开发版）下生效；
// 使用时还需在开发者工具「详情 → 本地设置」勾选
// 「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」。
// 体验版 / 正式版始终使用 API_ORIGIN。
// 若要在开发版直接连线上 https 域名，把 ALLOW_DEV_ORIGIN 改为 false。
export const ALLOW_DEV_ORIGIN = true
export const DEV_API_ORIGIN = 'http://localhost:3001'

// 单次请求超时（与 game.json 的 networkTimeout.request 保持一致）
export const REQUEST_TIMEOUT = 15000

// 与 Web 端 client/src/api.js 完全一致的存储 key，token 可跨端迁移
export const STORAGE_KEYS = {
  token: 'ferland-jwt',
  username: 'ferland-username'
}

// 运行环境：develop（开发者工具/开发版）| trial（体验版）| release（正式版）
export function getEnvVersion() {
  try {
    const info = wx.getAccountInfoSync()
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'develop'
  } catch (_) {
    return 'develop'
  }
}

export function resolveApiOrigin() {
  if (ALLOW_DEV_ORIGIN && getEnvVersion() === 'develop') return DEV_API_ORIGIN
  return API_ORIGIN
}

// request 层使用的基址，api.js 的相对 URL 会拼在它后面
export const API_BASE = `${resolveApiOrigin().replace(/\/+$/, '')}/api`

// 校验域名是否符合「线上 https + 无端口 + 非占位」的硬性要求。
// 正式版（release）不合法直接抛错，避免带占位域名提审；开发/体验版只告警。
export function assertApiOrigin(origin = resolveApiOrigin()) {
  const problems = []
  if (!/^https:\/\//i.test(origin || '')) problems.push('必须是 https:// 协议')
  if (/^https?:\/\/[^/:]+:\d+/.test(origin || '')) problems.push('不能带端口')
  if (/example\.com$/i.test(String(origin || '').replace(/\/+$/, '').replace(/^https?:\/\//, ''))) {
    problems.push('仍是占位域名（api.example.com）')
  }
  if (!problems.length) return true

  const message = `[config] API 域名不合法：${problems.join('；')}，当前值 ${origin}`
  if (getEnvVersion() === 'release') throw new Error(message)
  console.warn(message)
  return false
}
