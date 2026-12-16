// ====== 虚拟滚动列表：固定行高 + 只画可见区 ======
// 战斗日志最多保留 120 条（超出丢头部），但即便未来涨到几千条，绘制量也只和
// 屏幕高度有关。惯性采用指数衰减，移动端手感接近原生。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function VirtualList(opts) {
    opts = opts || {};
    this.rect = opts.rect || { x: 0, y: 0, w: 0, h: 0 };
    this.itemHeight = opts.itemHeight || 34;
    this.gap = opts.gap || 0;
    this.overscan = opts.overscan == null ? 1 : opts.overscan;
    this.items = [];
    this.scrollY = 0;
    this.velocity = 0;
    this.dragging = false;
    this.stickBottom = true;
    this.lastY = 0;
    this.lastT = 0;
    this.moved = 0;
  }

  VirtualList.prototype.step = function () { return this.itemHeight + this.gap; };

  // 设置矩形：布局在首帧才确定，这里要重新夹取滚动位置，否则会停在"旧视口"的底部
  VirtualList.prototype.setRect = function (r) {
    this.rect = r;
    if (this.stickBottom) this.scrollY = this.maxScroll();
    else this.clampScroll();
  };

  VirtualList.prototype.contentHeight = function () {
    if (!this.items.length) return 0;
    return this.items.length * this.itemHeight + (this.items.length - 1) * this.gap;
  };

  VirtualList.prototype.maxScroll = function () {
    return Math.max(0, this.contentHeight() - this.rect.h);
  };

  VirtualList.prototype.clampScroll = function () {
    this.scrollY = Math.max(0, Math.min(this.maxScroll(), this.scrollY));
  };

  // 追加/替换数据。默认保持"贴底跟随"，用户手动上滑后取消跟随。
  VirtualList.prototype.setItems = function (items, opts) {
    opts = opts || {};
    var wasBottom = opts.forceBottom || this.isAtBottom(4);
    this.items = items || [];
    if (wasBottom) {
      this.stickBottom = true;
      this.scrollY = this.maxScroll();
    } else {
      this.clampScroll();
    }
  };

  VirtualList.prototype.isAtBottom = function (tolerance) {
    return this.scrollY >= this.maxScroll() - (tolerance == null ? 2 : tolerance);
  };

  VirtualList.prototype.toBottom = function () {
    this.stickBottom = true;
    this.scrollY = this.maxScroll();
  };

  VirtualList.prototype.scrollBy = function (dy) {
    this.scrollY += dy;
    var max = this.maxScroll();
    if (this.scrollY < 0) this.scrollY = 0;
    if (this.scrollY > max) this.scrollY = max;
    this.stickBottom = this.isAtBottom(4);
  };

  VirtualList.prototype.visibleRange = function () {
    var step = this.step();
    var start = Math.floor(this.scrollY / step) - this.overscan;
    var end = Math.ceil((this.scrollY + this.rect.h) / step) + this.overscan;
    start = Math.max(0, start);
    end = Math.min(this.items.length, end);
    return { start: start, end: end };
  };

  // drawItem(item, index, rect) 由页面提供，负责画单行
  VirtualList.prototype.draw = function (ctx, drawItem) {
    this.scrollY = Math.max(0, Math.min(this.maxScroll(), this.scrollY));
    var range = this.visibleRange();
    var step = this.step();
    for (var i = range.start; i < range.end; i++) {
      var y = this.rect.y + i * step - this.scrollY;
      drawItem(this.items[i], i, { x: this.rect.x, y: y, w: this.rect.w, h: this.itemHeight });
    }
    return range;
  };

  VirtualList.prototype.drawScrollbar = function (ctx, color) {
    var max = this.maxScroll();
    if (max <= 0) return;
    var trackH = this.rect.h;
    var barH = Math.max(24, trackH * (trackH / this.contentHeight()));
    var barY = this.rect.y + (trackH - barH) * (this.scrollY / max);
    ctx.fillStyle = color || 'rgba(201,168,106,0.35)';
    ctx.fillRect(this.rect.x + this.rect.w - 2, barY, 2, barH);
  };

  VirtualList.prototype.touchStart = function (y, t) {
    this.dragging = true;
    this.lastY = y;
    this.lastT = t || 0;
    this.velocity = 0;
    this.moved = 0;
  };

  VirtualList.prototype.touchMove = function (y, t) {
    if (!this.dragging) return;
    var dy = this.lastY - y;
    this.moved += Math.abs(dy);
    this.lastY = y;
    if (t && this.lastT) {
      var dt = Math.max(1, t - this.lastT);
      this.velocity = 0.7 * this.velocity + 0.3 * (dy / dt);
    }
    this.lastT = t || this.lastT;
    this.scrollBy(dy);
  };

  VirtualList.prototype.touchEnd = function () {
    this.dragging = false;
    if (Math.abs(this.velocity) < 0.05) this.velocity = 0;
  };

  VirtualList.prototype.update = function (dt) {
    if (this.dragging || !this.velocity) return;
    this.scrollBy(this.velocity * dt);
    var decay = Math.pow(0.92, dt / 16);
    this.velocity *= decay;
    if (Math.abs(this.velocity) < 0.02 || this.scrollY <= 0 || this.scrollY >= this.maxScroll()) {
      this.velocity = 0;
    }
  };

  GT.list = { VirtualList: VirtualList };
})(typeof globalThis !== 'undefined' ? globalThis : this);
