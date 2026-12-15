// 渲染器 · 单 canvas 2D 占位画面
// M0 只负责证明「状态 → 画面」链路：读 @vue/reactivity 的 state/computed 并绘制。
// 13 个业务 View 的 UI 在后续里程碑按分包/场景拆分，不在这里堆逻辑。

const BG_TOP = '#0b1020'
const BG_BOTTOM = '#161d33'
const CARD = 'rgba(23, 31, 54, 0.85)'
const BORDER = 'rgba(120, 150, 255, 0.22)'
const TEXT = '#e8ecff'
const MUTED = '#8e9bc4'
const ACCENT = '#7aa2ff'
const OK = '#5fd6a5'
const WARN = '#ffb86b'
const ERR = '#ff7a90'

export function createRenderer({ surface, store }) {
  let fpsFrames = 0
  let fpsWindowStart = 0

  function draw(now) {
    const ctx = surface.ctx
    const w = surface.width
    const h = surface.height
    const pad = 16
    const top = surface.safeTop + 12
    const scale = Math.min(Math.max(w / 375, 0.9), 1.25)

    drawBackground(ctx, w, h, top)
    drawHeader(ctx, w, top, pad, scale, now)
    drawStatusCard(ctx, w, top + 58 * scale, pad, scale)
    drawFooter(ctx, w, h, pad, scale)
    trackFps(now)
  }

  function drawBackground(ctx, w, h, top) {
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, BG_TOP)
    bg.addColorStop(1, BG_BOTTOM)
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(122, 162, 255, 0.06)'
    ctx.lineWidth = 1
    for (let y = top; y < h; y += 56) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }
  }

  function drawHeader(ctx, w, top, pad, scale, now) {
    ctx.textBaseline = 'top'
    ctx.fillStyle = TEXT
    ctx.font = `bold ${Math.round(20 * scale)}px sans-serif`
    ctx.fillText('费兰德世界 · 小游戏 M0', pad, top)

    const pulse = 0.45 + Math.abs(Math.sin(now / 500)) * 0.55
    const online = store.state.net.lastError === ''
    ctx.fillStyle = online ? `rgba(95, 214, 165, ${pulse})` : `rgba(255, 122, 144, ${pulse})`
    ctx.beginPath()
    ctx.arc(w - pad - 6, top + 10 * scale, 5 * scale, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = MUTED
    ctx.font = `${Math.round(12 * scale)}px sans-serif`
    ctx.fillText(`${store.state.screen} · ${store.state.activeTab}`, pad, top + 30 * scale)
  }

  function drawStatusCard(ctx, w, top, pad, scale) {
    const cardX = pad
    const cardW = w - pad * 2
    const rowH = 30 * scale
    const rows = [
      ['玩家', `${store.displayName.value}  Lv.${store.level.value}`, TEXT],
      ['金币', String(store.gold.value), WARN],
      ['轮询', describePoll(store.state), store.state.poll.running ? OK : MUTED],
      ['延迟', `${store.state.net.latencyMs} ms · 成功 ${store.state.net.okCount} / 失败 ${store.state.net.failCount}`, MUTED],
      ['上次同步', describeSyncAge(store.syncAgeSeconds.value), MUTED],
      ['帧率', `${store.state.ui.fps} fps（绘制上限 30）`, MUTED]
    ]
    const cardH = rows.length * rowH + 20 * scale

    ctx.fillStyle = CARD
    ctx.fillRect(cardX, top, cardW, cardH)
    ctx.strokeStyle = BORDER
    ctx.lineWidth = 1
    ctx.strokeRect(cardX + 0.5, top + 0.5, cardW - 1, cardH - 1)

    ctx.textBaseline = 'middle'
    rows.forEach((row, index) => {
      const y = top + 10 * scale + rowH * index + rowH / 2
      ctx.font = `${Math.round(12 * scale)}px sans-serif`
      ctx.fillStyle = MUTED
      ctx.fillText(row[0], cardX + 12 * scale, y)

      ctx.font = `${Math.round(13 * scale)}px sans-serif`
      ctx.fillStyle = row[2]
      ctx.fillText(ellipsis(ctx, row[1], cardW - 92 * scale), cardX + 78 * scale, y)
    })

    // 错误/提示条
    const noticeY = top + cardH + 16 * scale
    const notice = store.state.net.lastError || store.state.ui.notice
    if (notice) {
      ctx.textBaseline = 'top'
      ctx.font = `${Math.round(12 * scale)}px sans-serif`
      ctx.fillStyle = store.state.net.lastError ? ERR : ACCENT
      ctx.fillText(ellipsis(ctx, notice, cardW), cardX, noticeY)
    }
  }

  function drawFooter(ctx, w, h, pad, scale) {
    const y = h - pad - 14 * scale
    ctx.textBaseline = 'top'
    ctx.font = `${Math.round(11 * scale)}px sans-serif`
    ctx.fillStyle = 'rgba(142, 155, 196, 0.7)'
    ctx.fillText('单 canvas · @vue/reactivity 状态层 · M1 起接入登录与业务视图', pad, y)
  }

  function trackFps(now) {
    if (!fpsWindowStart) {
      fpsWindowStart = now
      fpsFrames = 0
      return
    }
    fpsFrames += 1
    const elapsed = now - fpsWindowStart
    if (elapsed >= 500) {
      store.state.ui.fps = Math.round((fpsFrames * 1000) / elapsed)
      fpsFrames = 0
      fpsWindowStart = now
    }
  }

  return { draw }
}

function describePoll(state) {
  if (!state.auth.loggedIn) return '未登录 · 不发请求'
  if (!state.poll.running) return '已暂停'
  return `每 ${state.poll.intervalMs / 1000}s · 第 ${state.poll.tickCount} 次 · 后台切回补 ${Math.round(state.poll.lastGapMs / 1000)}s`
}

function describeSyncAge(seconds) {
  if (seconds < 0) return '尚未同步'
  if (seconds < 60) return `${seconds}s 前`
  return `${Math.floor(seconds / 60)}m 前`
}

function ellipsis(ctx, text, maxWidth) {
  const value = String(text == null ? '' : text)
  if (ctx.measureText(value).width <= maxWidth) return value
  let cut = value
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1)
  }
  return `${cut}…`
}
