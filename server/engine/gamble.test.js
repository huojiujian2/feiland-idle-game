// ====== 星际火箭（RocketCrash）· 下线开关 / RTP / 取消炸点 / 结算入账 ======
// 覆盖 v1.10 上架前整改：
//   1) 提审版本下线：默认关闭，引擎所有写入口 403
//   2) RTP：炸点分布改成 P(≥m)=1/m，任意收手倍数期望 RTP 恒为 1-houseEdge（<100%）
//   3) cancel：以服务端 crashAt 为准，炸点后不再全额退币
//   4) 结算入账：settlementLedger + assertSettlementReward + 不乘后台金币倍率
const { describe, it, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const gamble = require('./gamble');
const { settleGambleRound, ledgerIdFor } = require('./gamble-settlement');
const { grantGold } = require('./player');
const serverSettings = require('../server-settings');
const engine = require('./index');

const HOUSE_EDGE = gamble.DIFFICULTY.pig.houseEdge;
const PAYOUT_RTP = 1 - HOUSE_EDGE; // 0.8

describe('星际火箭：提审版本下线', () => {
  const oldEnv = process.env.GAMBLE_ENABLED;
  beforeEach(() => { delete process.env.GAMBLE_ENABLED; gamble.__setEnabled(null); gamble._clearAll(); });
  after(() => {
    if (oldEnv === undefined) delete process.env.GAMBLE_ENABLED;
    else process.env.GAMBLE_ENABLED = oldEnv;
    gamble.__setEnabled(null);
    gamble._clearAll();
  });

  it('默认关闭：下注/结算/取消/炸点全部不可用', () => {
    assert.equal(gamble.isEnabled(), false);
    const bet = gamble.placeBet({ username: 'rocket_off', difficulty: 'pig', isFree: false, bet: 1000 });
    assert.equal(bet.ok, false);
    assert.equal(bet.status, 403);
    const cashout = gamble.settleCashout({ username: 'rocket_off', cashoutTime: Date.now(), clientCashoutMult: 1.2 });
    assert.equal(cashout.ok, false);
    assert.equal(cashout.status, 403);
    const cancel = gamble.cancelRound('rocket_off');
    assert.equal(cancel.ok, false);
    assert.equal(cancel.status, 403);
    assert.equal(gamble.autoCrash('rocket_off'), null);
    assert.equal(gamble.getActiveRound('rocket_off'), null, '关闭时不会留下飞行中的仓位');
  });

  it('仅显式 GAMBLE_ENABLED=1 才启用', () => {
    process.env.GAMBLE_ENABLED = '1';
    assert.equal(gamble.isEnabled(), true);
    process.env.GAMBLE_ENABLED = '0';
    assert.equal(gamble.isEnabled(), false);
    process.env.GAMBLE_ENABLED = 'true';
    assert.equal(gamble.isEnabled(), false, '只认 1，避免误配文本值就上线');
  });
});

describe('星际火箭：RTP 不超过 100%', () => {
  it('炸点满足 P(crash ≥ m) ≈ 1/m，各收手倍数期望 RTP ≈ 80%', () => {
    const N = 200000;
    const samples = new Array(N);
    for (let i = 0; i < N; i++) samples[i] = gamble.generateCrashMult('pig');
    for (const m of [1.53, 2, 3.68, 5, 6.35, 9.5]) {
      let hit = 0;
      for (let i = 0; i < N; i++) if (samples[i] > m) hit += 1;
      const p = hit / N;
      const rtp = m * p * PAYOUT_RTP;
      assert.ok(Math.abs(p - 1 / m) < 0.01, `m=${m} 应满足 P(crash>m)≈1/m，实测 ${p.toFixed(4)}`);
      assert.ok(rtp < 1, `m=${m} 的 RTP 必须 < 100%，实测 ${(rtp * 100).toFixed(2)}%`);
      assert.ok(rtp > 0.75 && rtp < 0.85, `m=${m} 的 RTP 应≈80%，实测 ${(rtp * 100).toFixed(2)}%`);
    }
    // 回归备注：旧分布 pow(max,1-u) 在 3.68x 的 RTP = 3.68×(1-log10 3.68)×0.8 = 127.8%
    const oldRtp = 3.68 * (1 - Math.log10(3.68)) * PAYOUT_RTP;
    assert.ok(oldRtp > 1.27 && oldRtp < 1.29, '旧公式确实超过 100%（本用例锁住已被替换的算法特征）');
  });

  it('派彩公式：付费局 bet×m×(1-houseEdge)，免费局 freeRewardBase×m', () => {
    const paid = { isFree: false, bet: 1000, houseEdge: HOUSE_EDGE, freeRewardBase: 500 };
    assert.equal(gamble.calcPayout(paid, 3.68), Math.floor(1000 * 3.68 * 0.8));
    const free = { isFree: true, bet: 0, houseEdge: HOUSE_EDGE, freeRewardBase: 500 };
    assert.equal(gamble.calcPayout(free, 3.68), Math.floor(500 * 3.68));
  });
});

describe('星际火箭：cashout / cancel（开关开启时）', () => {
  // getActiveRound 用真实 Date.now() 判 TTL，因此 startAt 必须贴近当前时间
  function putRound(over = {}) {
    const startAt = Date.now();
    const round = {
      username: 'rocket_on',
      difficulty: 'pig',
      isFree: false,
      bet: 1000,
      crashMult: 5,
      crashAt: startAt + 20000,
      startAt,
      maxDuration: 30,
      maxMultiplier: 10,
      houseEdge: HOUSE_EDGE,
      freeRewardBase: 500,
      baseBetMin: 100,
      baseBetMax: 1e8,
      ...over,
    };
    gamble.setActiveRound(round);
    return round;
  }
  beforeEach(() => { gamble.__setEnabled(true); gamble._clearAll(); });
  afterEach(() => { gamble.__setEnabled(null); gamble._clearAll(); });

  it('placeBet 不向前端泄露炸点倍数', () => {
    const r = gamble.placeBet({ username: 'rocket_on', difficulty: 'pig', isFree: false, bet: 1000 });
    assert.equal(r.ok, true);
    assert.equal(r.round.crashMult, undefined, 'crashMult 不能下发');
    assert.ok(r.round.crashAt > r.round.startAt);
  });

  it('正常收手：按 calcPayout 派彩并清空仓位', () => {
    const round = putRound();
    const r = gamble.settleCashout({ username: 'rocket_on', cashoutTime: round.startAt + 9000, clientCashoutMult: 3.68 });
    assert.equal(r.result, 'win');
    assert.equal(r.payout, Math.floor(1000 * 3.68 * 0.8));
    assert.equal(r.startAt, round.startAt);
    assert.equal(gamble.getActiveRound('rocket_on'), null);
  });

  it('炸点后收手：即使上报倍数低于炸点也判输（以服务端 crashAt 为准）', () => {
    const round = putRound();
    const r = gamble.settleCashout({ username: 'rocket_on', cashoutTime: round.startAt + 20001, clientCashoutMult: 3.6 });
    assert.equal(r.result, 'lose');
    assert.equal(r.payout, 0);
    assert.equal(gamble.getActiveRound('rocket_on'), null);
  });

  it('上报倍数已达炸点：判输', () => {
    const round = putRound({ crashMult: 2 });
    const r = gamble.settleCashout({ username: 'rocket_on', cashoutTime: round.startAt + 9000, clientCashoutMult: 2.5 });
    assert.equal(r.result, 'lose');
    assert.equal(r.payout, 0);
  });

  it('倍数明显超出理论曲线：拒绝并清空仓位', () => {
    const round = putRound();
    const r = gamble.settleCashout({ username: 'rocket_on', cashoutTime: round.startAt + 1000, clientCashoutMult: 9 });
    assert.equal(r.ok, false);
    assert.equal(r.status, 400);
    assert.equal(gamble.getActiveRound('rocket_on'), null);
  });

  it('cancel 炸点前：退还本金（精确原额）', () => {
    const round = putRound();
    const r = gamble.cancelRound('rocket_on', round.startAt + 1000);
    assert.equal(r.cancelled, true);
    assert.equal(r.crashed, false);
    assert.equal(r.refund, 1000);
    assert.equal(gamble.getActiveRound('rocket_on'), null);
  });

  it('cancel 炸点后：不再退币，按已炸处理', () => {
    const round = putRound();
    const r = gamble.cancelRound('rocket_on', round.startAt + 20000);
    assert.equal(r.cancelled, false);
    assert.equal(r.crashed, true);
    assert.equal(r.refund, 0, '炸点后必须不能全额退币');
    assert.equal(gamble.getActiveRound('rocket_on'), null);
  });
});

describe('星际火箭：结算入账', () => {
  afterEach(() => { serverSettings.init(null); });

  it('派彩写入 settlementLedger，同局重放不二次发放', () => {
    const p = engine.createCharacter('gamble_ledger', 'GL');
    p.gold = 1000;
    const first = settleGambleRound(p, {
      startAt: 1700000000001, kind: 'cashout', payout: 250, bet: 100, mult: 2.5, crashMult: 4, isFree: false, difficulty: 'pig',
    });
    assert.equal(first.ok, true);
    assert.equal(first.credited, 250);
    assert.equal(p.gold, 1250);
    assert.equal(p.settlementLedger.length, 1);
    const entry = p.settlementLedger[0];
    assert.equal(entry.id, ledgerIdFor(1700000000001));
    assert.equal(entry.type, 'gamble_round');
    assert.deepEqual(entry.reward, { gold: 250 });
    assert.equal(engine.assertSettlementReward('gamble_round', entry.reward).valid, true);
    assert.equal(entry.fullResult.kind, 'cashout');

    // 同一局再来一次（例如重放 cancel）→ already，不入账
    const again = settleGambleRound(p, {
      startAt: 1700000000001, kind: 'cancel', payout: 100, bet: 100, mult: 1, isFree: false, difficulty: 'pig',
    });
    assert.equal(again.already, true);
    assert.equal(again.credited, 0);
    assert.equal(p.gold, 1250);
    assert.equal(p.settlementLedger.length, 1);
  });

  it('输局也入账（gold=0），阻断后续"取消退币"', () => {
    const p = engine.createCharacter('gamble_lose', 'GLose');
    p.gold = 0;
    const r = settleGambleRound(p, {
      startAt: 1700000000002, kind: 'crashed', payout: 0, bet: 500, mult: 3, crashMult: 3, isFree: false, difficulty: 'pig',
    });
    assert.equal(r.ok, true);
    assert.equal(r.credited, 0);
    assert.equal(p.gold, 0);
    assert.equal(p.settlementLedger.length, 1);
    assert.deepEqual(p.settlementLedger[0].reward, { gold: 0 });
    const replay = settleGambleRound(p, {
      startAt: 1700000000002, kind: 'cancel', payout: 500, bet: 500, isFree: false, difficulty: 'pig',
    });
    assert.equal(replay.already, true);
    assert.equal(p.gold, 0, '不能借取消把已炸的本金退回来');
  });

  it('后台金币倍率 >1 时派彩/退款不放大（防无限铸币）', () => {
    serverSettings.init({ getMeta: () => ({ serverConfig: { goldMultiplier: 10, expMultiplier: 1 } }) });
    assert.equal(serverSettings.goldMult(), 10);
    const p = engine.createCharacter('gamble_mult', 'GM');
    p.gold = 0;
    // 对照：普通产出点仍会乘倍率
    grantGold(p, 10);
    assert.equal(p.gold, 100);
    // 博彩派彩按服务端定价精确入账
    const r = settleGambleRound(p, {
      startAt: 1700000000003, kind: 'cashout', payout: 100, bet: 100, mult: 2, crashMult: 3, isFree: false, difficulty: 'pig',
    });
    assert.equal(r.ok, true);
    assert.equal(r.credited, 100);
    assert.equal(p.gold, 200);
  });

  it('取消退款不计入累计获得金币（防零成本刷成就/任务）', () => {
    const p = engine.createCharacter('gamble_refund', 'GR');
    p.gold = 500;
    const earnedBefore = p.questStats.totalGoldEarned;
    const r = settleGambleRound(p, {
      startAt: 1700000000004, kind: 'cancel', payout: 500, bet: 500, mult: 1, isFree: false, difficulty: 'pig',
    });
    assert.equal(r.credited, 500);
    assert.equal(p.gold, 1000);
    assert.equal(p.questStats.totalGoldEarned, earnedBefore, '退款不是收益，不能计入累计获得');
  });
});
