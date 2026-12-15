// 应用状态层 · @vue/reactivity
// 只存「界面需要的最小状态」；玩家存档仍以后端为准，前端不在此做结算。
// 独立玩法（斗鸡/公会/远征/火箭）的局部状态不写入 player，后续里程碑按需拆分。

import { reactive, computed } from '@vue/reactivity'

// 与 App.vue 的 activeTab 取值保持一致（主 Tab + 子页面）
export const VIEW_IDS = [
  'char', 'skill', 'bag', 'map', 'codex', 'evo', 'rank',
  'quest', 'pvp', 'boss', 'cock', 'expedition', 'guild', 'rocket', 'genesis'
]

export const MAIN_TABS = [
  { id: 'char', label: '角色' },
  { id: 'skill', label: '技能' },
  { id: 'map', label: '地图' },
  { id: 'bag', label: '背包' },
  { id: 'codex', label: '图鉴' }
]

export function createStore() {
  const state = reactive({
    // boot：尚未判断登录态；login：未登录；game：已登录
    screen: 'boot',
    activeTab: 'char',
    player: null,
    auth: {
      username: null,
      loggedIn: false
    },
    net: {
      inFlight: false,
      latencyMs: 0,
      okCount: 0,
      failCount: 0,
      lastError: '',
      lastSyncAt: 0
    },
    poll: {
      intervalMs: 5000,
      running: false,
      tickCount: 0,
      lastGapMs: 0
    },
    ui: {
      notice: '',
      fps: 0
    }
  })

  const level = computed(() => (state.player && typeof state.player.level === 'number' ? state.player.level : 0))
  const displayName = computed(() => {
    if (state.player) return state.player.charName || state.player.username || '冒险者'
    return state.auth.username || '未登录'
  })
  const gold = computed(() => (state.player && state.player.gold) || 0)
  const syncAgeSeconds = computed(() => (state.net.lastSyncAt ? Math.max(0, Math.floor((Date.now() - state.net.lastSyncAt) / 1000)) : -1))

  function setScreen(screen) {
    state.screen = screen
  }

  function setTab(tab) {
    if (VIEW_IDS.indexOf(tab) !== -1) state.activeTab = tab
  }

  function setNotice(text) {
    state.ui.notice = text || ''
  }

  function markAuth(username) {
    const name = username || null
    state.auth.username = name
    state.auth.loggedIn = !!name
    if (name) state.screen = 'game'
  }

  function markLogout() {
    state.auth.username = null
    state.auth.loggedIn = false
    state.player = null
    state.screen = 'login'
    state.poll.running = false
  }

  // 后端返回的完整 view 覆盖式写入；结算/奖励仍以前端展示、后端校验为准
  function setPlayer(player) {
    state.player = player || null
    if (player) state.net.lastSyncAt = Date.now()
  }

  function markSyncStart() {
    state.net.inFlight = true
  }

  function markSyncEnd(result, latencyMs) {
    state.net.inFlight = false
    state.net.latencyMs = latencyMs
    state.poll.tickCount += 1
    if (result && result.success) {
      state.net.okCount += 1
      state.net.lastError = ''
    } else {
      state.net.failCount += 1
      state.net.lastError = (result && result.message) || '同步失败'
    }
  }

  return {
    state,
    level,
    displayName,
    gold,
    syncAgeSeconds,
    setScreen,
    setTab,
    setNotice,
    markAuth,
    markLogout,
    setPlayer,
    markSyncStart,
    markSyncEnd
  }
}
