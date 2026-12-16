// ====== 数值/时间格式化：所有页面共用，避免各自实现一套 ======
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function num(n) {
    if (n == null || isNaN(n)) return '0';
    var v = Math.floor(Number(n));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 大数字缩写：12345 → 1.2万（属性面板横向空间有限）
  function short(n) {
    var v = Number(n) || 0;
    if (v >= 100000000) return (v / 100000000).toFixed(1) + '亿';
    if (v >= 10000) return (v / 10000).toFixed(1) + '万';
    return num(v);
  }

  function pct(a, b) {
    if (!b || b <= 0) return 0;
    return Math.max(0, Math.min(1, a / b));
  }

  function duration(seconds) {
    var s = Math.max(0, Math.floor(seconds || 0));
    if (s < 60) return s + ' 秒';
    var m = Math.floor(s / 60);
    if (m < 60) return m + ' 分钟';
    var h = Math.floor(m / 60);
    var rm = m % 60;
    if (h < 24) return rm ? h + ' 小时 ' + rm + ' 分' : h + ' 小时';
    var d = Math.floor(h / 24);
    var rh = h % 24;
    return rh ? d + ' 天 ' + rh + ' 小时' : d + ' 天';
  }

  function clock(ts) {
    var d = new Date(Number(ts) || Date.now());
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  GT.fmt = { num: num, short: short, pct: pct, duration: duration, clock: clock };
})(typeof globalThis !== 'undefined' ? globalThis : this);
