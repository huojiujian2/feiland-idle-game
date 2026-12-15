// ====== 星际火箭：路由层结算闭环（真实 HTTP） ======
// 验证 routes/gamble.js 与 engine/gamble-settlement 的接线：
//   - 炸点后取消不再退币
//   - 派彩/退款写入 settlementLedger 且金额精确（不乘后台金币倍率）
//   - 一局只入账一次
process.env.AUDIT_LOG = 'off';
process.env.DB_ENGINE = 'json';
delete require.cache[require.resolve('../store-sqlite')];

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const express = require('express');
const engine = require('../engine');
const gamble = require('../engine/gamble');
const serverSettings = require('../server-settings');
const { registerGambleRoutes } = require('./gamble');

let store;
let srv;
let base;
const dbFile = path.join(os.tmpdir(), `test-gamble-route-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);

function cleanDb() {
  for (const p of [dbFile, `${dbFile}.tmp`, `${dbFile}.bak`]) { try { fs.unlinkSync(p); } catch (_) {} }
}

async function post(pathname, body) {
  const res = await fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return { status: res.status, body: await res.json() };
}

function lastLedger(username) {
  const p = store.getPlayer(username);
  return p.settlementLedger[p.settlementLedger.length - 1];
}

describe('星际火箭：路由结算闭环', () => {
  before(async () => {
    store = require('../store');
    store.__setDbPath(dbFile);
    store.__resetStore();
    store.__setDisableSave(false);
    engine.setStore(store);
    serverSettings.init(store);
    // 后台金币倍率开到 5：普通产出会放大，博彩派彩/退款必须仍按原额
    store.getMeta().serverConfig = { goldMultiplier: 5, expMultiplier: 1, maxLevel: 0, maxGold: 0 };
    const p = engine.createCharacter('rocket_http', 'RocketHttp');
    p.gold = 10000;
    store.setPlayer('rocket_http', p);
    store.setAccount('rocket_http', { username: 'rocket_http', password: 'x', hasCharacter: true });
    gamble.__setEnabled(true);
    gamble._clearAll();

    const app = express();
    app.use(express.json());
    registerGambleRoutes(app, store);
    srv = http.createServer(app);
    await new Promise((resolve) => srv.listen(0, resolve));
    base = `http://127.0.0.1:${srv.address().port}`;
  });

  after(async () => {
    gamble.__setEnabled(null);
    gamble._clearAll();
    serverSettings.init(null);
    if (store) store.cancelSaveTimer();
    if (srv) await new Promise((resolve) => srv.close(resolve));
    cleanDb();
  });

  it('下注 → 炸点后取消：判输且不退币', async () => {
    const betRes = await post('/api/player/rocket_http/gamble/bet', { difficulty: 'pig', isFree: false, bet: 1000 });
    assert.equal(betRes.status, 200);
    assert.equal(store.getPlayer('rocket_http').gold, 9000);

    // 把炸点拨到过去，模拟"火箭已经炸了"
    const round = gamble.getActiveRound('rocket_http');
    gamble.setActiveRound({ ...round, crashAt: Date.now() - 1 });

    const res = await post('/api/player/rocket_http/gamble/cancel', {});
    assert.equal(res.status, 200);
    assert.equal(res.body.data.cancelled, false);
    assert.equal(res.body.data.refunded, 0);
    assert.equal(res.body.data.result, 'lose');
    assert.equal(store.getPlayer('rocket_http').gold, 9000, '炸点后取消必须不退币');
    const entry = lastLedger('rocket_http');
    assert.equal(entry.type, 'gamble_round');
    assert.deepEqual(entry.reward, { gold: 0 });
  });

  it('下注 → 正常收手：派彩精确入账（不乘后台 5 倍倍率）且写 ledger', async () => {
    await post('/api/player/rocket_http/gamble/bet', { difficulty: 'pig', isFree: false, bet: 1000 });
    assert.equal(store.getPlayer('rocket_http').gold, 8000);
    const res = await post('/api/player/rocket_http/gamble/cashout', { clientMult: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.result, 'win');
    assert.equal(res.body.data.payout, 800, 'bet 1000 × 1.0 × (1-0.2)');
    assert.equal(store.getPlayer('rocket_http').gold, 8800, '若乘倍率会变成 8000+4000');
    const entry = lastLedger('rocket_http');
    assert.deepEqual(entry.reward, { gold: 800 });
    assert.equal(entry.fullResult.kind, 'cashout');
  });

  it('下注 → 炸点前取消：本金原额退回（倍率 >1 不放大）', async () => {
    await post('/api/player/rocket_http/gamble/bet', { difficulty: 'pig', isFree: false, bet: 1000 });
    assert.equal(store.getPlayer('rocket_http').gold, 7800);
    const round = gamble.getActiveRound('rocket_http');
    gamble.setActiveRound({ ...round, crashAt: Date.now() + 60000 });
    const res = await post('/api/player/rocket_http/gamble/cancel', {});
    assert.equal(res.status, 200);
    assert.equal(res.body.data.cancelled, true);
    assert.equal(res.body.data.refunded, 1000);
    assert.equal(store.getPlayer('rocket_http').gold, 8800, '退款必须是原额，不能被金币倍率放大');
    const entry = lastLedger('rocket_http');
    assert.deepEqual(entry.reward, { gold: 1000 });
    assert.equal(entry.fullResult.kind, 'cancel');
  });

  it('重复取消/无仓位结算：不会二次发钱', async () => {
    const res = await post('/api/player/rocket_http/gamble/cancel', {});
    assert.equal(res.status, 200);
    assert.equal(res.body.data.cancelled, false);
    assert.equal(store.getPlayer('rocket_http').gold, 8800);
  });
});
