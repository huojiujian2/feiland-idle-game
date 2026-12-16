// ====== 布局内核：线性（行/列）+ 网格 ======
// 设计要点：布局只算矩形、不绘制，绘制与命中测试复用同一份矩形，避免"点到的地方
// 和画出来的地方对不上"。所有函数都是纯函数，可单测。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function rect(x, y, w, h) {
    return { x: x, y: y, w: w, h: h };
  }

  function inset(r, n) {
    if (typeof n === 'number') return rect(r.x + n, r.y + n, r.w - n * 2, r.h - n * 2);
    return rect(r.x + (n.left || 0), r.y + (n.top || 0),
      r.w - (n.left || 0) - (n.right || 0), r.h - (n.top || 0) - (n.bottom || 0));
  }

  function contains(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // 线性布局：items 里每项支持 size（固定）或 flex（按剩余空间分权重）
  function linear(r, dir, opts) {
    opts = opts || {};
    var items = opts.items || [];
    var gap = opts.gap || 0;
    var fixed = 0;
    var flexTotal = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].size != null) fixed += items[i].size;
      else flexTotal += (items[i].flex || 1);
    }
    var mainLen = dir === 'row' ? r.w : r.h;
    var available = mainLen - fixed - gap * Math.max(0, items.length - 1);
    var unit = flexTotal > 0 ? Math.max(0, available) / flexTotal : 0;
    var cursor = dir === 'row' ? r.x : r.y;
    var out = [];
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      var len = it.size != null ? it.size : (it.flex || 1) * unit;
      out.push(dir === 'row'
        ? rect(cursor, r.y, len, r.h)
        : rect(r.x, cursor, r.w, len));
      cursor += len + gap;
    }
    return out;
  }

  function row(r, opts) { return linear(r, 'row', opts); }
  function col(r, opts) { return linear(r, 'col', opts); }

  // 网格：固定列数，行高可固定或按内容等分
  function grid(r, opts) {
    opts = opts || {};
    var columns = Math.max(1, opts.columns || 2);
    var gap = opts.gap || 0;
    var count = opts.count || 0;
    var cellW = (r.w - gap * (columns - 1)) / columns;
    var cellH = opts.cellHeight != null
      ? opts.cellHeight
      : (r.h - gap * (Math.ceil(count / columns) - 1)) / Math.max(1, Math.ceil(count / columns));
    var out = [];
    for (var i = 0; i < count; i++) {
      var cx = r.x + (i % columns) * (cellW + gap);
      var cy = r.y + Math.floor(i / columns) * (cellH + gap);
      out.push(rect(cx, cy, cellW, cellH));
    }
    return out;
  }

  // 把矩形拆成上/中/下三段
  function split(r, parts) {
    var top = parts.top || 0;
    var bottom = parts.bottom || 0;
    var left = parts.left || 0;
    var right = parts.right || 0;
    return {
      top: rect(r.x, r.y, r.w, top),
      body: rect(r.x + left, r.y + top, r.w - left - right, r.h - top - bottom),
      bottom: rect(r.x, r.y + r.h - bottom, r.w, bottom),
      left: rect(r.x, r.y + top, left, r.h - top - bottom),
      right: rect(r.x + r.w - right, r.y + top, right, r.h - top - bottom),
    };
  }

  GT.layout = {
    rect: rect,
    inset: inset,
    contains: contains,
    row: row,
    col: col,
    linear: linear,
    grid: grid,
    split: split,
    clamp: function (v, min, max) { return v < min ? min : (v > max ? max : v); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
