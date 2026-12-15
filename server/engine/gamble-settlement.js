// ====== 星际火箭 · 结算入账（纯逻辑，可单测）· v1.10 ======
// 设计要点：
//   1. 每局只允许一条 settlementLedger 记录（id = gamble:round:<startAt>），
//      派彩 / 炸点 / 取消退款三条路径共用该 id → 天然幂等，重放不会二次发放。
//   2. reward 必须过 assertSettlementReward('gamble_round', { gold }) 白名单校验，
//      校验失败直接拒绝入账（500），不做任何兜底发放。
//   3. 金额已由引擎按服务端定价算出：派彩走 grantGold(..., { exact:true }) 不乘后台金币倍率
//      （否则倍率 >1 时"下注再取消"即可无限铸币）；本金退款直接加金币，不计成就/任务进度。
//   4. 调用方（routes/gamble.js）负责把本模块放在 store.withTransaction 内，
//      保证"加金币 + 写 ledger"与存档原子提交。

const { assertSettlementReward } = require('./settlement');
const { grantGold } = require('./player');
const svrCfg = require('../server-settings');

const LEDGER_TYPE = 'gamble_round';
const LEDGER_LIMIT = 100;

function ledgerIdFor(startAt) {
  return `${LEDGER_TYPE}:${startAt}`;
}

function ensureLedger(player) {
  if (!Array.isArray(player.settlementLedger)) player.settlementLedger = [];
  return player.settlementLedger;
}

// 本金退回：不是"赚到的钱"，直接加金币（含上限钳制），不计成就/任务进度，
// 否则"下注→取消"可以零成本刷 totalGoldEarned。
function creditRefund(player, amount) {
  const gold = Math.floor(Number(amount) || 0);
  if (gold <= 0) return 0;
  const before = Math.floor(player.gold || 0);
  player.gold = before + gold;
  svrCfg.applyGoldCap(player);
  return Math.floor(player.gold || 0) - before;
}

// 结算入账
//   s: { startAt, kind: 'cashout'|'crashed'|'cancel', payout, bet, mult, crashMult, isFree, difficulty }
//   返回 { ok, already, credited, ledgerId } / { ok:false, status, message }
function settleGambleRound(player, s) {
  const startAt = Number(s && s.startAt);
  if (!Number.isFinite(startAt)) return { ok: false, status: 500, message: '缺少对局标识 startAt' };
  const ledger = ensureLedger(player);
  const ledgerId = ledgerIdFor(startAt);
  // 幂等：同一局已有入账记录 → 不重复发放
  if (ledger.some((e) => e.id === ledgerId)) {
    return { ok: true, already: true, credited: 0, ledgerId };
  }
  const gold = Math.max(0, Math.floor(Number(s.payout) || 0));
  const reward = { gold };
  const v = assertSettlementReward(LEDGER_TYPE, reward);
  if (!v.valid) return { ok: false, status: 500, message: `结算奖励非法: ${v.message}` };

  const before = Math.floor(player.gold || 0);
  let credited;
  if (s.kind === 'cancel') {
    // 退款只是把本金还回去，不计入"累计获得金币"（防零成本刷成就/任务）
    credited = creditRefund(player, gold);
  } else {
    if (gold > 0) grantGold(player, gold, { exact: true });
    credited = Math.floor(player.gold || 0) - before;
  }

  ledger.push({
    id: ledgerId,
    at: Date.now(),
    type: LEDGER_TYPE,
    reward,
    source: ledgerId,
    fullResult: {
      kind: s.kind || null,
      bet: Math.floor(Number(s.bet) || 0),
      mult: Number.isFinite(Number(s.mult)) ? Number(s.mult) : null,
      crashMult: Number.isFinite(Number(s.crashMult)) ? Number(s.crashMult) : null,
      isFree: !!s.isFree,
      difficulty: s.difficulty || null,
    },
  });
  if (ledger.length > LEDGER_LIMIT) ledger.splice(0, ledger.length - LEDGER_LIMIT);
  return { ok: true, already: false, credited, ledgerId };
}

module.exports = { LEDGER_TYPE, LEDGER_LIMIT, ledgerIdFor, settleGambleRound };
