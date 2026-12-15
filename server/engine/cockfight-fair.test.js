// ====== 灵鸡斗场 · 夺冠率公平性（回归 v1.10 位置偏差） ======
// 旧实现"守擂者继承残血"：30 万局模拟下 6 号位夺冠率 79.5%、1~3 号位约 0.01%，
// 固定押 6 号即可稳定刷分。现改为每场重置血量的单循环赛，验收：6 号位 14%~19%。
const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const engine = require('./index');
const { CHICKENS } = require('../data/cockfight');

// 线性同余伪随机（可复现）
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 与 enterCockArena 相同的"8 选 6、不重复"
function pickLineup(rand) {
  const rest = CHICKENS.slice();
  const lineup = [];
  while (lineup.length < 6) lineup.push(rest.splice(Math.floor(rand() * rest.length), 1)[0].id);
  return lineup;
}

describe('灵鸡斗场 · 夺冠率与出场位置无关', () => {
  afterEach(() => engine.__resetSeams());

  it('30 万局：6 号位夺冠率落在 14%~19%，各位置都接近 1/6', () => {
    const pick = lcg(20261215);
    engine.__setRandom(lcg(987654321));
    const N = 300000;
    const counts = new Array(6).fill(0);
    for (let k = 0; k < N; k++) {
      const lineup = pickLineup(pick);
      const champId = engine.__simulateChampion(lineup);
      counts[lineup.indexOf(champId)] += 1;
    }
    const pct = counts.map(c => (c / N) * 100);
    const show = pct.map(p => p.toFixed(2) + '%').join(' / ');
    assert.ok(pct[5] >= 14 && pct[5] <= 19, `6 号位夺冠率应在 14%~19%，实测 ${show}`);
    for (let i = 0; i < 6; i++) {
      assert.ok(pct[i] >= 14 && pct[i] <= 19, `第 ${i + 1} 号位夺冠率应落在 14%~19%，实测 ${show}`);
    }
    // 旧缺陷特征：1~3 号位被压到 0.01%（这里必须彻底消失）
    assert.ok(pct.slice(0, 3).every(p => p > 10), `1~3 号位不应被压制，实测 ${show}`);
  });

  it('每场重置血量：同一份数值重复对战结果一致且入参不被改写', () => {
    engine.__setRandom(() => 0.5);
    const A = { id: 'a', name: '甲', atk: 5, def: 1, spd: 1, hp: 100, crit: 0 };
    const B = { id: 'b', name: '乙', atk: 1, def: 1, spd: 0.5, hp: 100, crit: 0 };
    const r1 = engine.__battleOnce(A, B);
    const r2 = engine.__battleOnce(A, B);
    assert.equal(r1.winner.id, r2.winner.id);
    assert.equal(A.hp, 100, '对战不得改写原数值（每场满血开局）');
    assert.equal(B.hp, 100);
  });

  it('单循环赛：6 只鸡共 15 场，冠军胜场 ≥ 1，战报保持精简', () => {
    engine.__setRandom(() => 0.5);
    const lineup = CHICKENS.slice(0, 6).map(c => c.id);
    const sim = engine.__simulateLineup(lineup, {});
    const matches = sim.lines.filter(l => l.startsWith('【第'));
    assert.equal(matches.length, 15, '6 只鸡两两交手一次 = 15 场');
    assert.ok(sim.lines.some(l => l.startsWith('👑 本局冠军')));
    assert.ok(sim.championWins >= 1, '冠军至少赢下 1 场');
    // 前端逐行 260ms 播放，战报必须控制在一屏可播完的长度
    assert.ok(sim.lines.length <= 20, `战报行数应 ≤ 20，实测 ${sim.lines.length}`);
  });
});
