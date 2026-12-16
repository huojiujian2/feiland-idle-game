// 平台存储适配 · localStorage → wx.*StorageSync
// 语义对齐 Web 端：读取不存在的 key 返回 null（wx.getStorageSync 返回空字符串）。
// 非小游戏环境（Node 自查脚本）使用内存 Map 兜底，便于在沙箱里验证。

const memory = new Map()

function hasWxStorage() {
  return typeof wx !== 'undefined' &&
    typeof wx.getStorageSync === 'function' &&
    typeof wx.setStorageSync === 'function'
}

export function getItem(key) {
  try {
    if (!hasWxStorage()) return memory.has(key) ? memory.get(key) : null
    const value = wx.getStorageSync(key)
    if (value === '' || value === undefined || value === null) return null
    return value
  } catch (e) {
    console.warn('[storage] getItem 失败:', key, e && e.message)
    return null
  }
}

export function setItem(key, value) {
  try {
    if (!hasWxStorage()) {
      memory.set(key, value)
      return
    }
    wx.setStorageSync(key, value)
  } catch (e) {
    console.warn('[storage] setItem 失败:', key, e && e.message)
  }
}

export function removeItem(key) {
  try {
    if (!hasWxStorage()) {
      memory.delete(key)
      return
    }
    wx.removeStorageSync(key)
  } catch (e) {
    console.warn('[storage] removeItem 失败:', key, e && e.message)
  }
}
