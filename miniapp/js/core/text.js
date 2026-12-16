// ====== 文本内核：测量缓存 + 中文断行（禁则）+ 绘制/省略 ======
// 小游戏里 measureText 是热路径（每帧日志、属性面板都要排版），所以：
//   1. 单次测量按「字体 + 文本」缓存，命中直接返回；
//   2. 整段断行结果按「字体 + 宽度 + 文本」缓存，日志条目滚动时不会重复排版；
//   3. 缓存设上限，超过整体清空（比 LRU 实现简单，且游戏内文本重复度高，够用）。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  var T = GT.theme;

  var measureCache = new Map();
  var wrapCache = new Map();
  var MEASURE_LIMIT = 2400;
  var WRAP_LIMIT = 600;

  // 行首禁则：这些标点不能出现在行首（中文排版规则）
  var NO_START = '，。、！？；：）》」』】…·%,.!?;:)]}”’';
  // 行尾禁则：这些标点不能出现在行尾
  var NO_END = '（《「『【([{“‘';

  function fontKey(f) { return f; }

  function setFont(ctx, f) {
    if (ctx.__gtFont !== f) {
      ctx.font = f;
      ctx.__gtFont = f;
    }
  }

  function widthOf(ctx, text, f) {
    text = text == null ? '' : String(text);
    var key = fontKey(f) + '\u0001' + text;
    var hit = measureCache.get(key);
    if (hit !== undefined) return hit;
    setFont(ctx, f);
    var w = ctx.measureText(text).width;
    if (measureCache.size > MEASURE_LIMIT) measureCache.clear();
    measureCache.set(key, w);
    return w;
  }

  var LATIN = /[A-Za-z0-9_'\u2019\-]/;

  // 分词：拉丁词（含数字/下划线/连字符）保持整体，CJK 逐字成块，空格单独成块
  function tokenize(text) {
    var out = [];
    var buf = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\n') {
        if (buf) { out.push(buf); buf = ''; }
        out.push('\n');
        continue;
      }
      if (LATIN.test(ch)) { buf += ch; continue; }
      if (buf) { out.push(buf); buf = ''; }
      out.push(ch);
    }
    if (buf) out.push(buf);
    return out;
  }

  function trimEnd(s) {
    return s.replace(/[ \t]+$/, '');
  }

  function wrap(ctx, text, maxWidth, f) {
    text = text == null ? '' : String(text);
    if (!text) return [];
    var key = f + '\u0001' + Math.round(maxWidth) + '\u0001' + text;
    var hit = wrapCache.get(key);
    if (hit) return hit;

    var lines = [];
    var tokens = tokenize(text);
    var line = '';

    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i];
      if (tk === '\n') {
        lines.push(trimEnd(line));
        line = '';
        continue;
      }
      // 行首禁则：标点直接挂到当前行（宁可轻微溢出，也不让标点领行）
      if (line && NO_START.indexOf(tk) >= 0) {
        line += tk;
        continue;
      }
      if (!line || widthOf(ctx, line + tk, f) <= maxWidth) {
        line += tk;
        continue;
      }
      // 需要换行：行尾禁则字符（左引号/左括号）跟着下一行一起走
      var carry = '';
      if (line && NO_END.indexOf(line.charAt(line.length - 1)) >= 0) {
        carry = line.charAt(line.length - 1);
        line = line.slice(0, -1);
      }
      lines.push(trimEnd(line));
      line = carry + (tk === ' ' ? '' : tk);
      // 单个 token 仍超宽（超长英文单词 / 连续数字）：按字符硬切
      while (widthOf(ctx, line, f) > maxWidth && line.length > 1) {
        var cut = line.length - 1;
        while (cut > 1 && widthOf(ctx, line.slice(0, cut), f) > maxWidth) cut--;
        lines.push(trimEnd(line.slice(0, cut)));
        line = line.slice(cut);
      }
    }
    if (line || lines.length === 0) lines.push(trimEnd(line));

    if (wrapCache.size > WRAP_LIMIT) wrapCache.clear();
    wrapCache.set(key, lines);
    return lines;
  }

  function ellipsis(ctx, text, maxWidth, f) {
    text = text == null ? '' : String(text);
    if (widthOf(ctx, text, f) <= maxWidth) return text;
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var probe = out + text.charAt(i);
      if (widthOf(ctx, probe + '…', f) > maxWidth) break;
      out = probe;
    }
    return out + '…';
  }

  function draw(ctx, text, x, y, opts) {
    opts = opts || {};
    var f = opts.font || T.sans(opts.size || T.size.base, opts.weight);
    setFont(ctx, f);
    ctx.fillStyle = opts.color || T.colors.text;
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = opts.baseline || 'middle';
    ctx.fillText(text == null ? '' : String(text), x, y);
    return widthOf(ctx, text, f);
  }

  // 多行文本：返回实际占用高度，便于上层继续排版
  function drawWrapped(ctx, text, rect, opts) {
    opts = opts || {};
    var f = opts.font || T.sans(opts.size || T.size.body);
    var lineHeight = opts.lineHeight || Math.round((opts.size || T.size.body) * 1.5);
    var lines = wrap(ctx, text, rect.w, f);
    var maxLines = opts.maxLines || lines.length;
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = ellipsis(ctx, lines[maxLines - 1] + '…', rect.w, f);
    }
    for (var i = 0; i < lines.length; i++) {
      draw(ctx, lines[i], rect.x, rect.y + lineHeight * i + lineHeight / 2, {
        font: f,
        color: i === 0 ? (opts.color || T.colors.text) : (opts.color2 || opts.color || T.colors.sub),
        align: opts.align,
      });
    }
    return lines.length * lineHeight;
  }

  GT.text = {
    measure: widthOf,
    setFont: setFont,
    wrap: wrap,
    ellipsis: ellipsis,
    draw: draw,
    drawWrapped: drawWrapped,
    clearCache: function () { measureCache.clear(); wrapCache.clear(); },
    stats: function () { return { measure: measureCache.size, wrap: wrapCache.size }; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
