// 渲染表面 · 单个上屏 canvas
// 小游戏里第一次 wx.createCanvas() 返回的就是屏幕上那张画布，
// 后续如需离屏画布才会再创建——M0 只保留这一张，避免额外显存。

export function createSurface() {
  if (typeof wx === 'undefined' || typeof wx.createCanvas !== 'function') {
    throw new Error('[canvas] 需要在微信小游戏容器中运行（wx.createCanvas 不可用）')
  }
  const canvas = wx.createCanvas()
  const ctx = canvas.getContext('2d')

  const surface = {
    canvas,
    ctx,
    width: 0,
    height: 0,
    dpr: 1,
    safeTop: 20,
    resize
  }

  function resize() {
    const info = readWindowInfo()
    // 低端机把像素比封顶 2x，避免 3x 屏上的填充率压力
    const dpr = Math.min(info.pixelRatio || 1, 2)
    const width = info.windowWidth || 375
    const height = info.windowHeight || 667

    surface.width = width
    surface.height = height
    surface.dpr = dpr
    surface.safeTop = (info.safeArea && info.safeArea.top) || 20

    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    // 重新设置物理尺寸会重置变换矩阵，这里按 dpr 重新缩放，绘制代码统一用逻辑像素
    if (typeof ctx.setTransform === 'function') ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(dpr, dpr)
  }

  resize()
  return surface
}

function readWindowInfo() {
  try {
    if (typeof wx.getWindowInfo === 'function') return wx.getWindowInfo()
    return wx.getSystemInfoSync()
  } catch (_) {
    return { windowWidth: 375, windowHeight: 667, pixelRatio: 2 }
  }
}
