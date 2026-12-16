// 小游戏入口（源码）· 构建后输出到根目录 game.js
// 职责：装配平台适配层、@vue/reactivity 状态、单 canvas 渲染与 5 秒轮询。
// 登录授权（wx.login）与业务 View 属于 M1+，本文件不发起任何写操作。

import api, { getToken, getUsername, setUnauthorizedHandler } from './shared/api.js'
import { API_ORIGIN, assertApiOrigin, resolveApiOrigin, getEnvVersion } from './platform/config.js'
import { createStore } from './core/store.js'
import { createSurface } from './core/canvas.js'
import { createRenderer } from './core/renderer.js'
import { createPoller } from './core/poller.js'

const envVersion = getEnvVersion()
// 正式版会在此校验域名（https / 无端口 / 非占位），不合法直接抛错
assertApiOrigin(API_ORIGIN)

const store = createStore()
const poller = createPoller({ store, api })

// 401 统一回调：清状态回登录态，具体跳转在 M1 登录页实现
setUnauthorizedHandler(() => {
  poller.stop()
  store.markLogout()
  store.setNotice('登录状态已过期，请重新登录')
})

const token = getToken()
const username = getUsername()
if (token && username) {
  store.markAuth(username)
  store.setScreen('game')
} else {
  store.setScreen('login')
  store.setNotice('M0 骨架：登录链路（wx.login / 账号登录）在 M1 接入')
}

const surface = createSurface()
const renderer = createRenderer({ surface, store })

const raf = typeof requestAnimationFrame === 'function'
  ? requestAnimationFrame
  : (cb) => setTimeout(() => cb(Date.now()), 16)

let visible = true
let lastDrawAt = 0

function frame(now) {
  raf(frame)
  if (!visible) return
  const t = typeof now === 'number' ? now : Date.now()
  // 渲染上限 30fps：静态界面不需要 60fps，降低低端机发热与掉电
  if (t - lastDrawAt < 33) return
  lastDrawAt = t
  renderer.draw(t)
}
raf(frame)

if (typeof wx !== 'undefined') {
  if (typeof wx.onWindowResize === 'function') {
    wx.onWindowResize(() => surface.resize())
  }
  if (typeof wx.onHide === 'function') {
    wx.onHide(() => {
      visible = false
      poller.onHide()
    })
  }
  if (typeof wx.onShow === 'function') {
    wx.onShow(() => {
      visible = true
      poller.onShow()
    })
  }
}

if (store.state.screen === 'game') poller.start()

console.log(`[minigame] boot env=${envVersion} api=${resolveApiOrigin()} token=${token ? 'yes' : 'no'}`)
