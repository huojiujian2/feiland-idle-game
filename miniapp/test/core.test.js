// ====== UI 内核单测：断行 / 布局 / 虚拟列表 ======
// 运行：node --test miniapp/test/*.test.js
// Canvas 用假实现：CJK 按字号宽、其它按 0.55 字号宽，足以验证断行与布局的边界逻辑。
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

function load(rel) {
  require(path.join(__dirname, '..', 'js', rel));
}

load('core/theme.js');
load('core/text.js');
load('core/layout.js');
load('core/list.js');

function fakeCtx() {
  return {
    font: '12px sans',
    measureText(text) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font) || [0, 12];
      const size = Number(m[1]);
      let w = 0;
      for (const ch of String(text)) {
        w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? size : size * 0.55;
      }
      return { width: w };
    },
  };
}

test('断行：每行不超过最大宽度，且标点不领行', () => {
  const ctx = fakeCtx();
  const font = GT.theme.sans(12);
  const text = '灰塔之下，手札自书。挂机的钟声每五秒敲响一次，记录着旅人击杀的每一只森林狼，' +
    '也记录着那些被遗忘在离线收益里的经验与金币，直到塔顶的灯火熄灭为止。';
  const lines = GT.text.wrap(ctx, text, 180, font);
  assert.ok(lines.length > 3, '应当折成多行');
  for (const line of lines) {
    assert.ok(GT.text.measure(ctx, line, font) <= 180 + 12 + 0.01, '单行超宽: ' + line);
    assert.ok(!/^[，。、！？；：）》」』】]/.test(line), '标点领行: ' + line);
  }
  assert.strictEqual(lines.join(''), text.replace(/\s/g, ''));
});

test('断行：结果命中缓存', () => {
  const ctx = fakeCtx();
  const font = GT.theme.sans(12);
  GT.text.clearCache();
  GT.text.wrap(ctx, '密语森林的黑熊正在靠近', 60, font);
  const first = GT.text.stats();
  GT.text.wrap(ctx, '密语森林的黑熊正在靠近', 60, font);
  const second = GT.text.stats();
  assert.strictEqual(first.wrap, second.wrap);
  assert.ok(second.measure >= 1);
});

test('布局：横向 flex 均分 + gap', () => {
  const rect = { x: 0, y: 0, w: 100, h: 20 };
  const cells = GT.layout.row(rect, { gap: 10, items: [{ flex: 1 }, { flex: 1 }] });
  assert.strictEqual(cells.length, 2);
  assert.strictEqual(cells[0].w, 45);
  assert.strictEqual(cells[1].x, 55);
});

test('布局：网格 2x2', () => {
  const cells = GT.layout.grid({ x: 10, y: 20, w: 200, h: 104 }, {
    columns: 2, gap: 8, count: 4, cellHeight: 48,
  });
  assert.strictEqual(cells.length, 4);
  assert.strictEqual(cells[1].x, 10 + (200 - 8) / 2 + 8);
  assert.strictEqual(cells[2].y, 20 + 48 + 8);
});

test('虚拟列表：贴底跟随 + 可见区不越界', () => {
  const list = new GT.list.VirtualList({ rect: { x: 0, y: 0, w: 200, h: 200 }, itemHeight: 40, gap: 2 });
  const items = Array.from({ length: 100 }, (_, i) => i);
  list.setItems(items);
  assert.ok(list.isAtBottom());
  const bottomRange = list.visibleRange();
  assert.strictEqual(bottomRange.end, 100, '贴底时应覆盖最后一条');
  assert.ok(bottomRange.end - bottomRange.start <= 6, '贴底时可见区只保留一屏');
  list.scrollBy(-100);
  assert.strictEqual(list.stickBottom, false);
  const range = list.visibleRange();
  assert.ok(range.start >= 0 && range.end <= 100);
  list.setItems(items.concat([101]));
  assert.strictEqual(list.items.length, 101);
  assert.ok(list.scrollY <= list.maxScroll());
});

test('虚拟列表：视口后确定时重新贴底（地图页首帧场景）', () => {
  const list = new GT.list.VirtualList({ itemHeight: 40, gap: 2 });
  list.setItems(Array.from({ length: 30 }, (_, i) => i));
  list.setRect({ x: 0, y: 100, w: 300, h: 200 });
  assert.ok(list.isAtBottom(), '布局确定后应贴底');
  assert.strictEqual(list.visibleRange().end, 30);
});
