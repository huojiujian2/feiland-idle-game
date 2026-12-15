// ====== 星际火箭：路由挂载开关（提审版本下线） ======
// 默认（GAMBLE_ENABLED 未设置）不得挂载任何 /gamble 路由；
// 只有显式 GAMBLE_ENABLED=1 才挂载（引擎写入口另有 403 兜底）。
const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const { registerRoutes } = require('./index');
const gamble = require('../engine/gamble');

function collectPaths() {
  const paths = [];
  const rec = (p) => { if (typeof p === 'string') paths.push(p); };
  const app = { get: rec, post: rec, put: rec, patch: rec, delete: rec, use: rec, all: rec };
  return { app, paths };
}

// 注册阶段只会用到 store 的少量方法，统一返回占位函数即可
const storeStub = new Proxy({}, { get: () => () => undefined });

describe('gamble 路由挂载开关', () => {
  after(() => { delete process.env.GAMBLE_ENABLED; gamble.__setEnabled(null); });

  it('默认下线：不挂载任何 /gamble 路由，其他玩法不受影响', () => {
    delete process.env.GAMBLE_ENABLED;
    gamble.__setEnabled(null);
    const { app, paths } = collectPaths();
    registerRoutes(app, storeStub);
    assert.equal(paths.some(p => p.includes('/gamble')), false, '不应出现任何 gamble 路由');
    assert.ok(paths.some(p => p.includes('/cockfight')), '斗鸡等玩法照常挂载');
    assert.ok(paths.some(p => p.includes('/expedition')), '远征求等玩法照常挂载');
  });

  it('GAMBLE_ENABLED=1：挂载下注/结算/取消入口（写入口可被引擎开关再兜一层）', () => {
    process.env.GAMBLE_ENABLED = '1';
    gamble.__setEnabled(null);
    const { app, paths } = collectPaths();
    registerRoutes(app, storeStub);
    for (const p of ['/gamble/bet', '/gamble/cashout', '/gamble/cancel', '/gamble/autoexplode']) {
      assert.ok(paths.some(x => x.includes(p)), `应挂载 ${p}`);
    }
  });
});
