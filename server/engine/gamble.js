// ====== 星际火箭 · 服务端引擎 · v1.10 ======
// Crash Game 玩法逻辑：
//   - 服务端生成"炸点"（crashMult），客户端本地渲染"当前倍数"动画
//   - 玩家在 currentMult < crashMult 时按"停止" → 按 cashoutMult 结算
//   - 玩家等到 currentMult ≥ crashMult（自动炸） → 全输
//
// 提审版本已下线该玩法（见 isEnabled）：
//   - 路由层不再挂载（routes/index.js），引擎所有写入口（下注/结算/取消/炸点）
//     在开关关闭时一律返回 403，避免"有开关时被误开"直接变成线上可玩。
//   - 仅显式 GAMBLE_ENABLED=1 才启用；默认关闭。
//
// RTP 设计（v1.10 修复）：
//   炸点采用行业标准分布 crashMult = 1/(1-u)，即 P(crashMult ≥ m) = 1/m。
//   付费局派彩 = bet × m × (1 - houseEdge)
//   → 期望 RTP = m × P(≥m) × (1-houseEdge) = 1-houseEdge（与收手倍数无关，恒 < 100%）。
//   旧实现用 pow(max, 1-u) 分布（P(≥m)=1-log_max(m)），配 m×0.8 的派彩会在
//   1.53x~6.35x 全区间形成正期望（3.68x 实测 RTP 127.8%），已修正。
//
// 安全设计：
//   - 炸点用 crypto.randomBytes 生成 u∈(0,1)（公平不可预测）
//   - 当前倍数由前端自渲染（不调服务端）→ 节省带宽
//   - 结算以服务端 crashAt 为准（时间到即炸），客户端上报倍数只作上限校验
//   - 每局独立内存缓存（带 TTL），过期未结算自动判定输
//   - 单用户同时只允许 1 个飞行中的仓位
//   - 金币入账统一走 engine/gamble-settlement（ledger + assertSettlementReward）
//
// 不依赖任何 npm 包，纯 Node 内置 crypto。

const crypto = require('crypto');

// ============ 玩法开关（提审版本下线） ============
//   null = 跟随环境变量；true/false = 测试 seam 强制
let _enabledOverride = null;
function isEnabled() {
  if (_enabledOverride !== null) return _enabledOverride;
  return String(process.env.GAMBLE_ENABLED || '').toLowerCase() === '1';
}
// 测试用：传入 null 恢复"跟随环境变量"
function __setEnabled(v) { _enabledOverride = v === null ? null : !!v; }

const DISABLED = { ok: false, status: 403, message: '星际火箭已下线' };

// ============ 难度档位 ============
//   maxMultiplier：最大倍数（封顶）
//   maxDuration：最长飞行时间（秒）—— 服务端用这个反算 maxRate
//   houseEdge：庄家抽水（0.05 = 5%）
//   freeRewardBase：免费局赢了的基础金币（按 cashoutMult 倍数乘）
//   baseBetMin：付费局单注最低金币
//   baseBetMax：付费局单注最高金币
//
// RTP（玩家回报率）与炸点分布绑定：
//   P(crashMult ≥ m) = 1/m，派彩 = bet × m × (1 - houseEdge)
//   → 任意收手倍数的期望 RTP 都是 1 - houseEdge（本档 80%），不会超过 100%
const DIFFICULTY = {
  pig:    { id: 'pig',    name: '天堂', color: '#e53935', maxMultiplier: 10,  maxDuration: 30, houseEdge: 0.20, freeRewardBase: 500,   baseBetMin: 100,     baseBetMax: 100000000   },
};

const DIFFICULTY_KEYS = Object.keys(DIFFICULTY);
const DEFAULT_DIFFICULTY = 'pig';

// 免费局每玩家每天 3 次
const FREE_ROUNDS_PER_DAY = 3;

// 单局缓存 TTL（超过这个时间客户端没按停止 → 视为自动炸）
const ROUND_TTL_MS = 35 * 1000;

// 反作弊：客户端报值与服务端反算值之差 > 0.3 倍视为作弊
const CHEAT_TOLERANCE = 0.3;

// ============ PRNG：生成 crashMult ============
//   标准 crash 分布：crashMult = 1/(1-u)，u ~ Uniform(0,1)
//   → P(crashMult ≥ m) = 1/m（1.01x 极常见，10x 约 10%，20x 约 5%…）
//   配合派彩 m×(1-houseEdge)，RTP 恒等于 1-houseEdge，不存在正期望区间。
function generateCrashMult(difficulty) {
  const cfg = DIFFICULTY[difficulty];
  if (!cfg) throw new Error('unknown difficulty');
  // 4 字节随机数 → 0~1 浮点
  const buf = crypto.randomBytes(4);
  const u = buf.readUInt32BE(0) / 0x100000000;
  if (u <= 0 || u >= 1) return generateCrashMult(difficulty);
  let x = 1 / (1 - u);
  if (x < 1.01) x = 1.01;
  if (x > cfg.maxMultiplier) x = cfg.maxMultiplier;
  return Number(x.toFixed(4));
}

// 当前倍数曲线（与前端共享的公式）
//   multiplier(t) = 1.0 + t × (max - 1.0) / maxDuration
function currentMultiplierAt(t, difficulty) {
  const cfg = DIFFICULTY[difficulty] || DIFFICULTY[DEFAULT_DIFFICULTY];
  if (t < 0) t = 0;
  if (t > cfg.maxDuration) t = cfg.maxDuration;
  const m = 1.0 + t * (cfg.maxMultiplier - 1.0) / cfg.maxDuration;
  return Number(m.toFixed(2));
}

// 验证客户端报值的合法性：cashoutMult 必须在 [1.00, crashMult] 内
function validateCashout(crashMult, cashoutMult) {
  if (!Number.isFinite(cashoutMult) || cashoutMult < 1.0) return false;
  // 上限：cashoutMult 必须 < crashMult（否则就是按晚了，输了）
  if (cashoutMult >= crashMult) return false;
  return true;
}

// 反作弊：根据 (startAt, cashoutTime, difficulty, clientCashoutMult) 比对合法性
//   客户端报值必须 <= 服务端按公式反算的理论值 + 容忍度
function antiCheatCheck(startAt, cashoutTime, difficulty, clientCashoutMult) {
  const elapsedMs = cashoutTime - startAt;
  if (elapsedMs < 0 || elapsedMs > ROUND_TTL_MS) return { ok: false, reason: 'time-invalid' };
  const cfg = DIFFICULTY[difficulty] || DIFFICULTY[DEFAULT_DIFFICULTY];
  const elapsedSec = elapsedMs / 1000;
  const theoreticalMax = 1.0 + elapsedSec * (cfg.maxMultiplier - 1.0) / cfg.maxDuration;
  if (clientCashoutMult > theoreticalMax + CHEAT_TOLERANCE) {
    return { ok: false, reason: 'client-time-tampering' };
  }
  return { ok: true };
}

// ============ 单局缓存 ============
//   key: username
//   value: {
//     username, difficulty, isFree, bet, crashMult, startAt,
//     maxDuration, houseEdge, maxMultiplier, baseBetMin, baseBetMax
//   }
const _rounds = new Map();

function getActiveRound(username) {
  const r = _rounds.get(username);
  if (!r) return null;
  const age = Date.now() - r.startAt;
  if (age > ROUND_TTL_MS) {
    _rounds.delete(username);
    return null;
  }
  return r;
}

function setActiveRound(round) {
  _rounds.set(round.username, round);
}

function clearActiveRound(username) {
  _rounds.delete(username);
}

// 派彩公式（唯一入口，路由与测试都走这里）
//   付费局：bet × m × (1 - houseEdge)
//   免费局：freeRewardBase × m（无本金，抽水含在封顶倍数里）
function calcPayout(round, cashoutMult) {
  if (round.isFree) return Math.floor(round.freeRewardBase * cashoutMult);
  return Math.floor(round.bet * cashoutMult * (1 - round.houseEdge));
}

// ============ 主入口：创建一局 ============
function placeBet({ username, difficulty, isFree, bet }) {
  if (!isEnabled()) return { ...DISABLED };
  if (!username) return { ok: false, message: '用户名缺失' };
  if (!DIFFICULTY_KEYS.includes(difficulty)) return { ok: false, message: '难度无效' };
  const cfg = DIFFICULTY[difficulty];

  // 已有飞行中的仓位
  if (getActiveRound(username)) {
    return { ok: false, message: '上一局尚未结束', status: 409 };
  }

  bet = Math.floor(Number(bet) || 0);
  if (bet < 0) bet = 0;
  if (!isFree) {
    if (bet < cfg.baseBetMin) return { ok: false, message: `本档最低投注 ${cfg.baseBetMin} 金币` };
    if (bet > cfg.baseBetMax) return { ok: false, message: `本档最高投注 ${cfg.baseBetMax.toLocaleString()} 金币` };
  } else {
    // 免费局：固定 0
    bet = 0;
  }

  const crashMult = generateCrashMult(difficulty);
  const startAt = Date.now();
  // 计算从 startAt 到炸点的时刻（毫秒）
  //   currentMultiplier(t) = = 1.0 + t × (max - 1.0) / maxDuration
  //   → t_at_crash = (crashMult - 1.0) × maxDuration / (max - 1.0)
  const tAtCrash = (crashMult - 1.0) * cfg.maxDuration / (cfg.maxMultiplier - 1.0);
  const crashAt = startAt + Math.max(200, tAtCrash * 1000); // 至少 200ms 后炸
  const round = {
    username,
    difficulty,
    isFree: !!isFree,
    bet,
    crashMult,
    crashAt,
    startAt,
    maxDuration: cfg.maxDuration,
    maxMultiplier: cfg.maxMultiplier,
    houseEdge: cfg.houseEdge,
    freeRewardBase: cfg.freeRewardBase,
    baseBetMin: cfg.baseBetMin,
    baseBetMax: cfg.baseBetMax,
  };
  setActiveRound(round);
  return {
    ok: true,
    round: {
      difficulty,
      isFree: !!isFree,
      bet,
      startAt,
      crashAt, // 客户端用来判定"火箭炸了"——超过此时刻禁用收手
      maxDuration: cfg.maxDuration,
      maxMultiplier: cfg.maxMultiplier,
      baseBetMin: cfg.baseBetMin,
      baseBetMax: cfg.baseBetMax,
      // 注意：crashMult 故意不返回给客户端（防前端偷看具体炸点倍数）
    },
  };
}

// ============ 主入口：结算 ============
//   v1.10：以服务端 crashAt 为准判定是否已炸（不再只看客户端上报倍数），
//          派彩走 calcPayout，RTP 恒为 1-houseEdge。
function settleCashout({ username, cashoutTime, clientCashoutMult }) {
  if (!isEnabled()) return { ...DISABLED };
  const round = getActiveRound(username);
  if (!round) return { ok: false, message: '当前没有正在进行的局', status: 404 };

  const loseResult = (reason, mult) => ({
    ok: true,
    result: 'lose',
    reason,
    difficulty: round.difficulty,
    startAt: round.startAt,
    mult,
    crashMult: round.crashMult,
    payout: 0,
    bet: round.bet,
    isFree: round.isFree,
  });

  // 反作弊：客户端报值 vs 服务端反算
  const cfg = DIFFICULTY[round.difficulty] || DIFFICULTY[DEFAULT_DIFFICULTY];
  const elapsedMs = Number(cashoutTime) - round.startAt;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > ROUND_TTL_MS) {
    clearActiveRound(username);
    return { ok: false, message: '时间戳非法（可能作弊）', status: 400 };
  }
  const elapsedSec = elapsedMs / 1000;
  const theoreticalMax = 1.0 + elapsedSec * (cfg.maxMultiplier - 1.0) / cfg.maxDuration;
  if (!Number.isFinite(clientCashoutMult) || clientCashoutMult < 1.0) {
    clearActiveRound(username);
    return { ok: false, message: '倍数无效', status: 400 };
  }
  if (clientCashoutMult > theoreticalMax + CHEAT_TOLERANCE) {
    clearActiveRound(username);
    return { ok: false, message: '时间戳异常，请刷新后再试', status: 400 };
  }

  // 已过炸点（服务端时间）→ 判输；避免"炸后才上报小额倍数"薅到保底
  if (Number(cashoutTime) >= round.crashAt) {
    clearActiveRound(username);
    return loseResult('crashed', round.crashMult);
  }
  // 客户端报值已达炸点 → 按晚了，判输
  if (clientCashoutMult >= round.crashMult) {
    clearActiveRound(username);
    return loseResult('crashed', round.crashMult);
  }

  const payout = calcPayout(round, clientCashoutMult);
  clearActiveRound(username);
  return {
    ok: true,
    result: 'win',
    difficulty: round.difficulty,
    startAt: round.startAt,
    mult: Number(clientCashoutMult.toFixed(2)),
    crashMult: round.crashMult,
    payout,
    bet: round.bet,
    isFree: round.isFree,
    elapsedMs,
  };
}

// 放弃当前局（客户端异常退出）
//   v1.10：炸点后不再允许"取消退币"——到点即视为已炸（派彩 0），
//          只有炸点前取消才退还本金（且退款金额 = 原下注额，不乘任何倍率）
function cancelRound(username, now) {
  if (!isEnabled()) return { ...DISABLED };
  const round = getActiveRound(username);
  if (!round) return { ok: true, cancelled: false };
  const at = Number.isFinite(now) ? now : Date.now();
  clearActiveRound(username);
  if (at >= round.crashAt) {
    return {
      ok: true,
      cancelled: false,
      crashed: true,
      startAt: round.startAt,
      difficulty: round.difficulty,
      mult: round.crashMult,
      crashMult: round.crashMult,
      bet: round.bet,
      isFree: round.isFree,
      refund: 0,
    };
  }
  return {
    ok: true,
    cancelled: true,
    crashed: false,
    startAt: round.startAt,
    difficulty: round.difficulty,
    bet: round.bet,
    isFree: round.isFree,
    refund: round.isFree ? 0 : round.bet,
  };
}

// 自动炸（前端主动轮询或后端定时器触发）
function autoCrash(username) {
  if (!isEnabled()) return null;
  const round = getActiveRound(username);
  if (!round) return null;
  clearActiveRound(username);
  return {
    username,
    startAt: round.startAt,
    difficulty: round.difficulty,
    mult: round.crashMult,
    crashMult: round.crashMult,
    bet: round.bet,
    isFree: round.isFree,
    elapsedMs: Date.now() - round.startAt,
  };
}

// ============ 工具 ============
function getDifficultyList() {
  return DIFFICULTY_KEYS.map((k) => {
    const c = DIFFICULTY[k];
    return {
      id: c.id,
      name: c.name,
      color: c.color,
      maxMultiplier: c.maxMultiplier,
      maxDuration: c.maxDuration,
      houseEdge: c.houseEdge,
      baseBetMin: c.baseBetMin,
      baseBetMax: c.baseBetMax,
    };
  });
}

function getDifficulty(id) {
  return DIFFICULTY[id] || null;
}

// 测试用：清空所有缓存
function _clearAll() {
  _rounds.clear();
}

module.exports = {
  DIFFICULTY,
  DEFAULT_DIFFICULTY,
  DIFFICULTY_KEYS,
  FREE_ROUNDS_PER_DAY,
  ROUND_TTL_MS,
  CHEAT_TOLERANCE,
  isEnabled,
  __setEnabled,
  generateCrashMult,
  currentMultiplierAt,
  calcPayout,
  validateCashout,
  antiCheatCheck,
  getActiveRound,
  setActiveRound,
  clearActiveRound,
  placeBet,
  settleCashout,
  cancelRound,
  autoCrash,
  getDifficultyList,
  getDifficulty,
  _clearAll,
};