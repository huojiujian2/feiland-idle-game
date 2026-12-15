// 轮询调度 · 5 秒同步（对齐 Web 端 App.vue）
// 三个约束：
//   1. 同一时刻只允许一个请求在途（inFlight 去重）；
//   2. 切后台立即停表，回到前台马上补一次（后端按 lastTick 结算，不依赖前端心跳）；
//   3. 401 / 未登录时不再发起请求，交给统一回调跳登录态。

export function createPoller({ store, api, intervalMs }) {
  const period = intervalMs || store.state.poll.intervalMs
  let timer = null
  let hiddenAt = 0

  async function tick() {
    const username = store.state.auth.username
    if (!username) {
      stop()
      return
    }
    if (store.state.net.inFlight) return

    store.markSyncStart()
    const startedAt = Date.now()
    let result = null
    try {
      result = await api.getPlayerLight(username)
    } catch (e) {
      result = { success: false, message: (e && e.message) || '同步异常' }
    }
    const latency = Date.now() - startedAt

    store.markSyncEnd(result, latency)
    if (result && result.success) {
      const player = (result.data && result.data.player) || result.player
      if (player) store.setPlayer(player)
    }
  }

  function start() {
    if (!store.state.auth.username) return
    if (timer) {
      // 已在跑：仍然立即补一次（切回前台时用），inFlight 会去重
      tick()
      return
    }
    store.state.poll.running = true
    timer = setInterval(() => { tick() }, period)
    tick()
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
    store.state.poll.running = false
  }

  function onHide() {
    hiddenAt = Date.now()
    stop()
  }

  function onShow() {
    // 首次启动不是「切回」，由入口统一 start，避免重复拉取
    if (!hiddenAt) return
    if (!store.state.auth.username) {
      hiddenAt = 0
      return
    }
    const gap = Date.now() - hiddenAt
    hiddenAt = 0
    store.state.poll.lastGapMs = gap
    start()
  }

  return { start, stop, onHide, onShow, tick }
}
