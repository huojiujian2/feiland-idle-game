// ====== 游戏壳：画布缩放、主循环、触摸路由、页面栈、轮询调度 ======
// 坐标系：所有绘制都用「390 逻辑宽」的设计坐标；平台层负责把物理像素
// 与触摸坐标换算进来。这样同一份代码在 iPhone / 安卓 / H5 验证壳里表现一致。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  var T = GT.theme;

  function Game(platform) {
    this.platform = platform;
    this.canvas = platform.canvas;
    this.ctx = platform.ctx;

    var dpr = platform.pixelRatio || 1;
    this.scale = Math.min(platform.width / T.designWidth, 1.24);
    this.pixelRatio = dpr;
    this.width = platform.width / this.scale;
    this.height = platform.height / this.scale;
    this.safeTop = (platform.safeTop || 0) / this.scale;
    this.safeBottom = (platform.safeBottom || 0) / this.scale;

    this.canvas.width = Math.round(platform.width * dpr);
    this.canvas.height = Math.round(platform.height * dpr);
    this.ctx.setTransform(dpr * this.scale, 0, 0, dpr * this.scale, 0, 0);

    this.pages = {};
    this.page = null;
    this.pageId = null;
    this.player = null;

    this.hit = GT.hit.create();
    this.modal = new GT.modal.ModalStack();
    this.focus = null;
    this.pressedId = null;
    this.now = 0;
    this.lastTs = 0;
    this.touch = null;
    this.timers = {};
    this.running = false;

    this.frame = this.frame.bind(this);
  }

  Game.prototype.registerPage = function (id, page) {
    this.pages[id] = page;
    page.id = id;
  };

  Game.prototype.start = function (firstPage) {
    var self = this;
    this.platform.onTouch(function (ev) { self.onTouch(ev); });
    this.platform.onShow(function () { self.onShow(); });
    this.platform.onHide(function () { self.onHide(); });
    GT.api.init(this.platform);
    GT.api.setUnauthorizedHandler(function () { self.logout('登录已过期，请重新登录'); });
    this.go(firstPage || 'login', {});
    this.running = true;
    this.platform.requestFrame(this.frame);
  };

  Game.prototype.frame = function (ts) {
    if (!this.running) return;
    var dt = this.lastTs ? Math.min(64, ts - this.lastTs) : 16;
    this.lastTs = ts;
    this.now += dt;
    this.modal.update(dt);
    if (this.page) {
      if (this.page.update) this.page.update(dt, this);
    }
    this.tickTimers(this.now);
    this.render();
    this.platform.requestFrame(this.frame);
  };

  Game.prototype.render = function () {
    var ctx = this.ctx;
    ctx.setTransform(this.pixelRatio * this.scale, 0, 0, this.pixelRatio * this.scale, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.hit.begin();
    if (this.page) this.page.draw(ctx, this);
    this.modal.draw(ctx, this);
  };

  Game.prototype.go = function (id, params) {
    var page = this.pages[id];
    if (!page) {
      console.warn('[game] 未注册页面:', id);
      return;
    }
    this.blurField();
    if (this.page && this.page.onExit) this.page.onExit(this);
    this.pageId = id;
    this.page = page;
    if (page.onEnter) page.onEnter(this, params || {});
  };

  // ---- 轮询调度 ----------------------------------------------------------
  // 页面注册后由主循环驱动；后台切回时若已超期 1.5 个周期，立刻补一次，
  // 保证「锁屏 10 分钟后回来」不会等下一次完整周期才有数据。
  Game.prototype.schedule = function (key, interval, fn) {
    this.timers[key] = { interval: interval, fn: fn, last: this.now, running: false, missed: 0 };
  };

  Game.prototype.unschedule = function (key) {
    delete this.timers[key];
  };

  Game.prototype.tickTimers = function (now) {
    for (var key in this.timers) {
      var t = this.timers[key];
      if (t.running || now - t.last < t.interval) continue;
      t.last = now;
      t.running = true;
      (function (task) {
        Promise.resolve().then(task.fn).catch(function (e) {
          console.warn('[poll] ' + key + ' 失败:', e && e.message);
        }).then(function () { task.running = false; });
      })(t);
    }
  };

  Game.prototype.flushTimers = function () {
    for (var key in this.timers) {
      this.timers[key].last = 0;
    }
  };

  Game.prototype.onShow = function () {
    // 从后台回来：立即补一次轮询，并修正时间基准，避免 dt 巨大导致惯性异常
    this.lastTs = 0;
    this.flushTimers();
    if (this.page && this.page.onShow) this.page.onShow(this);
  };

  Game.prototype.onHide = function () {
    this.blurField();
    if (this.page && this.page.onHide) this.page.onHide(this);
  };

  // ---- 触摸 --------------------------------------------------------------
  Game.prototype.onTouch = function (ev) {
    var x = ev.x / this.scale;
    var y = ev.y / this.scale;
    var ctx = this.ctx;

    if (ev.type === 'start') {
      this.touch = { x: x, y: y, moved: 0, target: this.modal.hasModal() ? 'modal' : 'page' };
      if (this.touch.target === 'page') {
        this.pressedId = null;
        var region = this.hit.find(x, y);
        if (region && region.onDown) region.onDown();
        if (this.page && this.page.onTouchStart) this.page.onTouchStart(x, y, ev.t);
      }
      return;
    }

    if (!this.touch) return;

    if (ev.type === 'move') {
      var d = Math.abs(x - this.touch.x) + Math.abs(y - this.touch.y);
      if (d > this.touch.moved) this.touch.moved = d;
      if (this.touch.target === 'page' && this.page && this.page.onTouchMove) {
        this.page.onTouchMove(x, y, ev.t);
      }
      return;
    }

    // end / cancel
    if (this.touch.target === 'modal') {
      if (ev.type === 'end' && this.touch.moved < 14) this.modal.onTap(x, y);
      this.touch = null;
      return;
    }

    if (this.page && this.page.onTouchEnd) this.page.onTouchEnd(x, y, ev.t);
    if (ev.type === 'end' && this.touch.moved < 14) {
      var target = this.hit.find(x, y);
      if (target && target.onTap) target.onTap();
    }
    this.pressedId = null;
    this.touch = null;
    void ctx;
  };

  // ---- 输入 --------------------------------------------------------------
  Game.prototype.focusField = function (field) {
    if (this.focus === field) return;
    if (this.focus) this.focus.focused = false;
    this.focus = field;
    field.focused = true;
    var self = this;
    this.platform.showKeyboard({
      defaultValue: field.value,
      maxLength: field.maxLength,
      onInput: function (v) { field.setValue(v); },
      onConfirm: function (v) { field.setValue(v); self.blurField(); },
      onComplete: function (v) { field.setValue(v); self.blurField(); },
    });
  };

  Game.prototype.blurField = function () {
    if (!this.focus) return;
    this.focus.focused = false;
    this.focus = null;
    this.platform.hideKeyboard();
  };

  // ---- 会话 --------------------------------------------------------------
  Game.prototype.setPlayer = function (view) {
    if (view) this.player = view;
  };

  Game.prototype.logout = function (message) {
    this.player = null;
    this.timers = {};
    GT.api.setAuth('', '');
    this.modal.closeAll();
    this.go('login', {});
    if (message) this.toast(message, { tone: 'error', duration: 2600 });
  };

  Game.prototype.toast = function (text, opts) {
    this.modal.toast(text, opts);
  };

  // 离线收益弹窗：数据完全来自服务端 offlineSummary，前端只做展示/格式化
  Game.prototype.showOffline = function (summary, opts) {
    if (!summary || !summary.offlineSeconds) return false;
    opts = opts || {};
    this.modal.push({
      id: 'offline-summary',
      title: '离线手札',
      subtitle: '灰塔的记录不会因你离开而停笔',
      lines: [
        { label: '离线时长', value: GT.fmt.duration(summary.offlineSeconds) },
        { label: '获得经验', value: '+' + GT.fmt.num(summary.expGained || 0), color: T.colors.blue },
        { label: '获得金币', value: '+' + GT.fmt.num(summary.goldGained || 0), color: T.colors.gold },
        { label: '击杀数', value: GT.fmt.num(summary.killCount || 0) + ' 只' },
        { label: '等级提升', value: summary.levelUps ? '+' + summary.levelUps + ' 级' : '—', color: summary.levelUps ? T.colors.green : T.colors.sub },
        { label: '首领击杀', value: summary.bossKills ? summary.bossKills + ' 只' : '—' },
      ],
      buttons: [{ label: '收起手札' }],
      closable: true,
      onClose: opts.onClose,
    });
    return true;
  };

  GT.app = { Game: Game };
})(typeof globalThis !== 'undefined' ? globalThis : this);
