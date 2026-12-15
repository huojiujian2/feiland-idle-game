// API 请求封装 · 小程序移植版
// 来源：client/src/api.js（Web 端），方法名、参数签名、URL 模板逐字一致，
// 仅替换三处平台依赖：
//   1) 传输：fetch → ../platform/request.js（wx.request Promise 化，保留 401 统一回调）
//   2) 存储：localStorage → ../platform/storage.js（wx.*StorageSync）
//   3) 基址：const BASE = '/api' → ../platform/config.js 的 API_BASE（域名可配置）
// 认证 key 与语义沿用 Web 端，定义在 platform/config.js 的 STORAGE_KEYS。
//
// 契约守护：node miniapp/scripts/contract-diff.mjs（CI 可跑）

import { request, setUnauthorizedHandler as setPlatformUnauthorizedHandler } from '../platform/request.js'
import { getItem, setItem, removeItem } from '../platform/storage.js'
import { STORAGE_KEYS } from '../platform/config.js'

const TOKEN_KEY = STORAGE_KEYS.token
const USERNAME_KEY = STORAGE_KEYS.username

// 全局 401 回调（由应用入口设置）：注册到 platform/request 的统一出口
export function setUnauthorizedHandler(fn) { setPlatformUnauthorizedHandler(fn) }
export function getToken() { try { return getItem(TOKEN_KEY) } catch (_) { return null } }
export function getUsername() { try { return getItem(USERNAME_KEY) } catch (_) { return null } }
export function clearAuth() {
  try { removeItem(TOKEN_KEY) } catch (_) {}
  try { removeItem(USERNAME_KEY) } catch (_) {}
}
export function setAuth(token, username) {
  try {
    setItem(TOKEN_KEY, token)
    if (username) setItem(USERNAME_KEY, username)
  } catch (_) {}
}

export default {
  // 账号
  register(username, password) {
    return request('/register', { method: 'POST', body: JSON.stringify({ username, password }) })
  },
  async login(username, password) {
    const r = await request('/login', { method: 'POST', body: JSON.stringify({ username, password }) })
    // 登录成功后保存 token
    if (r && r.success && r.token) {
      setAuth(r.token, r.username || username)
    }
    return r
  },
  async createCharacter(username, charName) {
    const r = await request(`/player/${username}/create-character`, { method: 'POST', body: JSON.stringify({ charName }) })
    // 创建角色成功后 token 可能不变（已在登录时拿到）；若服务端同时返回新 token 也覆盖
    if (r && r.success && r.token) setAuth(r.token, r.username || username)
    return r
  },

  // 玩家
  getPlayer(username) { return request(`/player/${username}`) },
  // v1.03 杠杆 2：轻量 view（前端轮询专用）
  //   跳过 withTransaction + calculateIdle → 不触发 JSON.stringify(data) 120MB
  //   行为与 getPlayer 一致，但响应时间 <1ms（命中缓存时）
  getPlayerLight(username) { return request(`/player/${username}/view-light`) },
  // v1.05 地图页专属轻视图（只含 logs/currentArea/strategy 等地图页字段）
  getPlayerMap(username) { return request(`/player/${username}/view-map`) },
  // v1.05 全服公告（公开只读，对比 latestId 检测新公告）
  getAnnouncements() { return request('/announce') },
  changeArea(username, areaId) { return request(`/player/${username}/area`, { method: 'POST', body: JSON.stringify({ areaId }) }) },
  allocateAttributes(username, allocation) { return request(`/player/${username}/attributes`, { method: 'POST', body: JSON.stringify(allocation) }) },
  autoAllocate(username) { return request(`/player/${username}/auto-allocate`, { method: 'POST' }) },
  applyPresetRatio(username, ratio) { return request(`/player/${username}/attr-presets/apply-by-ratio`, { method: 'POST', body: JSON.stringify({ ratio }) }) },

  // 属性预设
  setAvatar(username, avatar) {
    return request(`/player/${username}/avatar`, { method: 'POST', body: JSON.stringify({ avatar: avatar || '' }) })
  },
  saveAttrPreset(username, payload) {
    let body;
    if (typeof payload === 'string') {
      body = { name: payload };
    } else {
      body = payload;
    }
    return request(`/player/${username}/attr-presets`, {
      method: 'POST', body: JSON.stringify(body)
    })
  },
  applyAttrPreset(username, presetId) {
    return request(`/player/${username}/attr-presets/${presetId}/apply`, { method: 'POST' })
  },
  deleteAttrPresetBySlot(username, slot) {
    return request(`/player/${username}/attr-presets/delete-by-slot`, { method: 'POST', body: JSON.stringify({ slot }) })
  },
  deleteAttrPreset(username, presetId) {
    return request(`/player/${username}/attr-presets/${presetId}`, { method: 'DELETE' })
  },

  // v1.09：星际火箭（Crash Game）
  gambleConfig(username) { return request(`/player/${username}/gamble/config`) },
  gambleBet(username, payload) { return request(`/player/${username}/gamble/bet`, { method: 'POST', body: JSON.stringify(payload || {}) }) },
  gambleCashout(username, clientMult) { return request(`/player/${username}/gamble/cashout`, { method: 'POST', body: JSON.stringify({ clientMult }) }) },
  gambleAutoexplode(username) { return request(`/player/${username}/gamble/autoexplode`, { method: 'POST' }) },
  gambleCancel(username) { return request(`/player/${username}/gamble/cancel`, { method: 'POST' }) },
  gambleStatus(username) { return request(`/player/${username}/gamble/status`) },
  gambleHistory(username) { return request(`/player/${username}/gamble/history`) },

  // 转生点商店
  getReincShop(username) {
    return request(`/reinc-shop${username ? `?username=${encodeURIComponent(username)}` : ''}`)
  },
  buyReincShopItem(username, itemId, option) {
    return request('/reinc-shop/buy', {
      method: 'POST', body: JSON.stringify({ username, itemId, option })
    })
  },

  // 职业
  chooseJob(username, jobPath) { return request(`/player/${username}/job`, { method: 'POST', body: JSON.stringify({ jobPath }) }) },
  getJobs() { return request('/data/jobs') },

  // 词条
  equipAffix(username, affixId, slot) { return request(`/player/${username}/affix`, { method: 'POST', body: JSON.stringify({ affixId, slot }) }) },
  unequipAffix(username, affixId) { return request(`/player/${username}/affix/unequip`, { method: 'POST', body: JSON.stringify({ affixId }) }) },
  getAffixes() { return request('/data/affixes') },

  // 装备
  equip(username, itemUid) { return request(`/player/${username}/equip`, { method: 'POST', body: JSON.stringify({ itemUid }) }) },
  unequip(username, slot) { return request(`/player/${username}/unequip`, { method: 'POST', body: JSON.stringify({ slot }) }) },

  // 商店
  getShop(username) { return request(`/shop${username ? `?username=${encodeURIComponent(username)}` : ''}`) },
  buy(username, itemId, count) { return request(`/player/${username}/buy`, { method: 'POST', body: JSON.stringify({ itemId, count }) }) },
  useItem(username, itemId, count) { return request(`/player/${username}/use`, { method: 'POST', body: JSON.stringify({ itemId, count }) }) },

  // 出售
  sellMaterial(username, itemName, count) { return request(`/player/${username}/sell-material`, { method: 'POST', body: JSON.stringify({ itemName, count }) }) },
  sellEquip(username, itemUid) { return request(`/player/${username}/sell-equip`, { method: 'POST', body: JSON.stringify({ itemUid }) }) },
  sellEquipsByLevel(username, maxLevel) { return request(`/player/${username}/sell-equip-by-level`, { method: 'POST', body: JSON.stringify({ maxLevel }) }) },

  // 区域
  getAreas() { return request('/areas') },

  // 种族进化
  evolve(username) { return request(`/player/${username}/evolve`, { method: 'POST' }) },

  // 附魔
  enchant(username, itemUid, recipeId) { return request(`/player/${username}/enchant`, { method: 'POST', body: JSON.stringify({ itemUid, recipeId }) }) },

  // 法则
  learnLaw(username, lawId) { return request(`/player/${username}/learn-law`, { method: 'POST', body: JSON.stringify({ lawId }) }) },

  // 登神
  ascend(username) { return request(`/player/${username}/ascend`, { method: 'POST' }) },

  // 图鉴
  getCodex() { return request('/codex') },

  // 排行榜
  getLeaderboard(type, username) {
    const q = username ? `?type=${type}&username=${encodeURIComponent(username)}` : `?type=${type}`;
    return request(`/leaderboard${q}`)
  },
  reincarnate(username) { return request(`/player/${username}/reincarnate`, { method: 'POST' }) },
  autoReincarnate(username, times, targetLevel) {
    return request(`/player/${username}/auto-reincarnate`, { method: 'POST', body: JSON.stringify({ times, targetLevel }) })
  },
  getReincarnationInfo(username) { return request(`/player/${username}/reincarnation`) },
  markReincarnHintShown(username) { return request(`/player/${username}/reincarn-hint-shown`, { method: 'POST' }) },
  upgradeEquipment(username, itemUid) {
    return request(`/player/${username}/equipment/upgrade`, {
      method: 'POST',
      body: JSON.stringify({ itemUid })
    })
  },
  mergeEquipment(username, itemUids) {
    return request(`/player/${username}/equipment/merge`, {
      method: 'POST',
      body: JSON.stringify({ itemUids })
    })
  },
  reforgeEquipment(username, itemUid) {
    return request(`/player/${username}/equipment/reforge`, {
      method: 'POST',
      body: JSON.stringify({ itemUid })
    })
  },
  sortInventory(username) {
    return request(`/player/${username}/inventory/sort`, {
      method: 'POST',
      body: JSON.stringify({})
    })
  },
  // 世界 BOSS
  getWorldBoss(username) {
    const q = username ? `?username=${encodeURIComponent(username)}` : '';
    return request(`/worldboss/active${q}`);
  },
  attackWorldBoss(username) {
    return request(`/player/${username}/worldboss/attack`, { method: 'POST' })
  },

  // 称号
  getTitles(username) { return request(`/player/${username}/titles`) },
  equipTitle(username, key) { return request(`/player/${username}/titles/equip`, { method: 'POST', body: JSON.stringify({ key }) }) },

  // 灵鸡斗场
  getCockfight(username) { return request(`/player/${username}/cockfight`) },
  enterCockArena(username) { return request(`/player/${username}/cockfight/enter`, { method: 'POST' }) },
  resolveCockRound(username, bet, intervention, createdAt) {
    return request(`/player/${username}/cockfight/resolve`, { method: 'POST', body: JSON.stringify({ bet, intervention, createdAt }) })
  },
  exchangeCockfightTitle(username, titleKey) {
    return request(`/player/${username}/cockfight/exchange`, { method: 'POST', body: JSON.stringify({ titleKey }) })
  },

  // 创世之书
  getGenesis(username) { return request(`/player/${username}/genesis`) },
  birthMonster(username, draft) { return request(`/player/${username}/genesis/monster`, { method: 'POST', body: JSON.stringify(draft) }) },
  forgeEquip(username, draft) { return request(`/player/${username}/genesis/equip`, { method: 'POST', body: JSON.stringify(draft) }) },
  deleteGenesis(username, kind, id) { return request(`/player/${username}/genesis/delete`, { method: 'POST', body: JSON.stringify({ kind, id }) }) },
  getPlayerNames() { return request('/players/names') },

  // 战斗策略
  setStrategy(username, strategy) { return request(`/player/${username}/strategy`, { method: 'POST', body: JSON.stringify({ strategy }) }) },

  // 远征
  getExpeditionConfig() { return request('/expedition/config') },
  getExpedition(username) { return request(`/player/${username}/expedition`) },
  dispatchExpedition(username, areaId, durationKey) { return request(`/player/${username}/expedition/dispatch`, { method: 'POST', body: JSON.stringify({ areaId, durationKey }) }) },
  chooseExpeditionEvent(username, eventId, choiceId) { return request(`/player/${username}/expedition/event/choose`, { method: 'POST', body: JSON.stringify({ eventId, choiceId }) }) },
  claimExpedition(username, expeditionId) { return request(`/player/${username}/expedition/claim`, { method: 'POST', body: JSON.stringify({ expeditionId }) }) },

  // 公会
  getGuilds(q, page, pageSize) {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (page) qs.set('page', String(page));
    if (pageSize) qs.set('pageSize', String(pageSize));
    const s = qs.toString();
    return request(`/guilds${s ? `?${s}` : ''}`);
  },
  getMyGuild(username) { return request(`/player/${username}/guild`) },
  createGuild(username, name) { return request(`/player/${username}/guild/create`, { method: 'POST', body: JSON.stringify({ name }) }) },
  joinGuild(username, guildId) { return request(`/player/${username}/guild/join`, { method: 'POST', body: JSON.stringify({ guildId }) }) },
  leaveGuild(username) { return request(`/player/${username}/guild/leave`, { method: 'POST' }) },
  kickGuildMember(username, targetUsername) { return request(`/player/${username}/guild/kick`, { method: 'POST', body: JSON.stringify({ targetUsername }) }) },
  updateGuildRole(username, targetUsername, role) { return request(`/player/${username}/guild/role`, { method: 'POST', body: JSON.stringify({ targetUsername, role }) }) },
  transferGuild(username, targetUsername) { return request(`/player/${username}/guild/transfer`, { method: 'POST', body: JSON.stringify({ targetUsername }) }) },
  updateGuildAnnouncement(username, text) { return request(`/player/${username}/guild/announcement`, { method: 'POST', body: JSON.stringify({ text }) }) },
  donateGuild(username, donateId) { return request(`/player/${username}/guild/donate`, { method: 'POST', body: JSON.stringify({ donateId }) }) },
  disbandGuild(username) { return request(`/player/${username}/guild/disband`, { method: 'POST' }) },

  // 任务
  claimDaily(username, questId) { return request(`/player/${username}/quest/daily/${questId}/claim`, { method: 'POST' }) },
  claimChest(username) { return request(`/player/${username}/quest/chest/claim`, { method: 'POST' }) },
  claimAchievement(username, achId) { return request(`/player/${username}/quest/achievement/${achId}/claim`, { method: 'POST' }) },
  claimDailyActive(username, tier) { return request(`/player/${username}/daily-active/claim`, { method: 'POST', body: JSON.stringify({ tier }) }) },

  // 引导
  updateTutorial(username, step) { return request(`/player/${username}/tutorial`, { method: 'POST', body: JSON.stringify({ step }) }) },

  // 竞技场
  getOpponents(username) { return request(`/arena/opponents/${username}`) },
  challenge(username, targetUsername, isBot, requestId) {
    return request('/arena/challenge', {
      method: 'POST',
      body: JSON.stringify({ username, targetUsername, isBot, requestId })
    })
  },
  getArenaRanking() { return request('/arena/ranking') },
  getArenaRecords(username) { return request(`/arena/records/${username}`) },
  getArenaShop(username) { return request(`/arena/shop${username ? `?username=${encodeURIComponent(username)}` : ''}`) },
  buyArenaItem(username, itemId) {
    return request('/arena/buy', {
      method: 'POST',
      body: JSON.stringify({ username, itemId })
    })
  },
  getArenaSeason(username) {
    const q = username ? `?username=${encodeURIComponent(username)}` : '';
    return request(`/arena/season${q}`)
  },
  getArenaRewards(period, username) {
    const q = username ? `?username=${encodeURIComponent(username)}` : '';
    return request(`/arena/rewards/${period}${q}`)
  },
}