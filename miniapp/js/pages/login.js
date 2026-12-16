// ====== 登录 / 注册页（含首次建角） ======
// 交互：账号密码 → /api/login → 已有角色直接进角色页；无角色则切到「铸造角色」表单。
// 微信端进入本页会先静默 wx.login 拿 code（会话凭证就绪，等后端开放 wx 登录端点后再用），
// 实际登录仍走 /api/login，不擅自改接口契约。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  GT.pages = GT.pages || {};

  var page = {
    mode: 'login',        // login | register
    view: 'auth',         // auth | create
    loading: false,
    error: '',
    wxReady: false,
    serverOk: null,       // null=检测中，true/false
    fields: null,
    userField: null,
    passField: null,
    nameField: null,

    ensureFields: function () {
      if (this.fields) return;
      this.userField = new GT.input.Field({
        id: 'login-user', label: '账号', placeholder: '3-32 位，字母 / 数字 / 中文',
        maxLength: 32,
      });
      this.passField = new GT.input.Field({
        id: 'login-pass', label: '密码', placeholder: '至少 6 位', secure: true, maxLength: 32,
      });
      this.nameField = new GT.input.Field({
        id: 'create-name', label: '角色名', placeholder: '为你的手札署个名', maxLength: 32,
      });
      this.fields = true;
    },

    onEnter: function (game) {
      this.ensureFields();
      this.error = '';
      this.loading = false;
      this.view = 'auth';
      game.blurField();
      if (game.platform.kind === 'wx' && !this.wxReady && game.platform.wxLogin) {
        var self = this;
        game.platform.wxLogin().then(function (code) {
          self.wxCode = code;
          self.wxReady = true;
        }).catch(function () { self.wxReady = false; });
      }
      if (this.serverOk === null) {
        var p = this;
        GT.api.getAreas().then(function (r) { p.serverOk = !!r.success; });
      }
    },

    submit: function (game) {
      if (this.loading) return;
      var self = this;
      var user = (this.userField.value || '').trim();
      var pass = this.passField.value || '';

      if (this.view === 'create') {
        var charName = (this.nameField.value || '').trim();
        if (!charName) {
          this.error = '请输入角色名';
          return;
        }
        this.loading = true;
        GT.api.createCharacter(user, charName).then(function (r) {
          self.loading = false;
          if (r.success && r.data) {
            game.setPlayer(r.data);
            game.blurField();
            game.go('character');
          } else {
            self.error = r.message || '创建角色失败';
          }
        });
        return;
      }

      if (user.length < 3) { this.error = '账号至少 3 个字符'; return; }
      if (pass.length < 6) { this.error = '密码至少 6 位'; return; }
      this.error = '';
      this.loading = true;

      var task = this.mode === 'login'
        ? GT.api.login(user, pass)
        : GT.api.register(user, pass).then(function (r) {
          if (!r.success) return r;
          // 注册成功后直接登录，少一次手输
          return GT.api.login(user, pass);
        });

      task.then(function (r) {
        self.loading = false;
        if (!r.success) {
          self.error = r.message || '请求失败';
          return;
        }
        if (!r.hasCharacter || !r.data) {
          // 已登录但还没有角色 → 切建角表单
          self.view = 'create';
          self.userField.setValue(user);
          self.passField.setValue(pass);
          self.error = '';
          self.nameField.setValue(user);
          game.toast('账号已就绪，请为角色命名');
          return;
        }
        game.setPlayer(r.data);
        game.blurField();
        if (r.offlineSummary) {
          game.go('character');
          game.showOffline(r.offlineSummary);
        } else {
          game.go('character');
        }
      });
    },

    draw: function (ctx, game) {
      var t = GT.theme;
      var w = GT.widgets;
      var self = this;
      w.drawBackground(ctx, game);

      var top = Math.max(game.safeTop + 54, game.height * 0.11);

      // 标题区
      GT.text.draw(ctx, '灰塔手札', game.width / 2, top + 18, {
        font: t.serif(34, '600'), color: t.colors.goldBright, align: 'center',
      });
      GT.text.draw(ctx, 'GREY TOWER NOTES', game.width / 2, top + 46, {
        font: t.sans(8.5, '500'), color: t.colors.goldDim, align: 'center',
      });
      // 装饰线：两侧细线 + 中间菱形
      var lineY = top + 62;
      ctx.fillStyle = 'rgba(201,168,106,0.35)';
      ctx.fillRect(game.width / 2 - 92, lineY, 60, 1);
      ctx.fillRect(game.width / 2 + 32, lineY, 60, 1);
      ctx.beginPath();
      ctx.moveTo(game.width / 2, lineY - 3);
      ctx.lineTo(game.width / 2 + 4, lineY);
      ctx.lineTo(game.width / 2, lineY + 3);
      ctx.lineTo(game.width / 2 - 4, lineY);
      ctx.closePath();
      ctx.fill();
      GT.text.draw(ctx, '灰塔之下，手札自书', game.width / 2, lineY + 22, {
        font: t.serif(12), color: t.colors.sub, align: 'center',
      });

      // 卡片
      var cardW = Math.min(336, game.width - 48);
      var cardX = (game.width - cardW) / 2;
      var cardY = lineY + 46;
      var pad = 18;
      var cardH = this.view === 'create' ? 300 : 284;
      w.panel(ctx, { x: cardX, y: cardY, w: cardW, h: cardH }, {
        fill: 'rgba(20,23,31,0.94)', stroke: t.colors.line, radius: 5,
      });
      ctx.strokeStyle = 'rgba(201,168,106,0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cardX + 4.5, cardY + 4.5, cardW - 9, cardH - 9);

      var innerX = cardX + pad;
      var innerW = cardW - pad * 2;
      var y = cardY + pad;

      if (this.view === 'auth') {
        // 分段控件：登录 / 注册
        var tabH = 32;
        var halfW = innerW / 2;
        ['login', 'register'].forEach(function (mode, i) {
          var active = self.mode === mode;
          var rx = innerX + i * halfW;
          ctx.fillStyle = active ? 'rgba(201,168,106,0.14)' : 'transparent';
          w.roundRect(ctx, rx, y, halfW, tabH, 3);
          ctx.fill();
          if (active) {
            ctx.strokeStyle = t.colors.goldDim;
            ctx.stroke();
          }
          GT.text.draw(ctx, mode === 'login' ? '登录' : '注册', rx + halfW / 2, y + tabH / 2, {
            font: t.sans(t.size.body, active ? '600' : '400'),
            color: active ? t.colors.goldBright : t.colors.faint,
            align: 'center',
          });
          game.hit.add({
            id: 'auth-tab-' + mode, x: rx, y: y, w: halfW, h: tabH,
            onTap: function () {
              if (self.mode === mode) return;
              self.mode = mode;
              self.error = '';
            },
          });
        });
        y += tabH + 12;

        GT.input.draw(ctx, game, this.userField, { x: innerX, y: y, w: innerW, h: 54 });
        y += 64;
        GT.input.draw(ctx, game, this.passField, { x: innerX, y: y, w: innerW, h: 54 });
        y += 66;

        GT.text.draw(ctx, this.error || (this.mode === 'register' ? '注册后将自动登录' : ' '), innerX, y + 2, {
          font: t.sans(t.size.tiny),
          color: this.error ? t.colors.danger : t.colors.faint,
        });
        y += 16;

        w.button(ctx, game, { x: innerX, y: y, w: innerW, h: 44 }, {
          id: 'auth-submit',
          label: this.loading ? '连接灰塔中…' : (this.mode === 'login' ? '进入灰塔' : '注册并进入'),
          disabled: this.loading,
          onTap: function () { self.submit(game); },
        });
      } else {
        GT.text.draw(ctx, '铸造你的角色', innerX, y + 8, {
          font: t.serif(16, '600'), color: t.colors.goldBright,
        });
        GT.text.draw(ctx, '账号 ' + this.userField.value, innerX, y + 26, {
          font: t.sans(t.size.tiny), color: t.colors.faint,
        });
        y += 40;
        GT.input.draw(ctx, game, this.nameField, { x: innerX, y: y, w: innerW, h: 54 });
        y += 68;
        GT.text.draw(ctx, this.error || '角色名将显示在灰塔的手札上', innerX, y + 2, {
          font: t.sans(t.size.tiny),
          color: this.error ? t.colors.danger : t.colors.faint,
        });
        y += 16;
        w.button(ctx, game, { x: innerX, y: y, w: innerW, h: 44 }, {
          id: 'create-submit',
          label: this.loading ? '铸造中…' : '铸造角色',
          disabled: this.loading,
          onTap: function () { self.submit(game); },
        });
        y += 52;
        game.hit.add({
          id: 'back-auth', x: innerX, y: y - 6, w: innerW, h: 18,
          onTap: function () { self.view = 'auth'; self.error = ''; },
        });
        GT.text.draw(ctx, '← 返回登录', innerX + innerW / 2, y + 2, {
          font: t.sans(t.size.tiny), color: t.colors.faint, align: 'center',
        });
      }

      // 底部：健康游戏忠告（备案要求）+ 连接状态
      var footY = Math.min(game.height - 26, cardY + cardH + 26);
      var advice = [
        '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。',
        '适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。',
      ];
      for (var i = 0; i < advice.length; i++) {
        GT.text.draw(ctx, advice[i], game.width / 2, footY + i * 12, {
          font: t.sans(7.5), color: 'rgba(154,164,180,0.45)', align: 'center',
        });
      }
      var status = this.serverOk === null ? '正在连接服务器…'
        : (this.serverOk ? '服务器已连接 · v0.1.0' : '服务器未连接 · 请检查 3001 端口');
      GT.text.draw(ctx, status, game.width / 2, footY + 30, {
        font: t.sans(8), color: this.serverOk === false ? t.colors.danger : 'rgba(154,164,180,0.5)',
        align: 'center',
      });
      if (this.wxReady) {
        GT.text.draw(ctx, '微信会话已就绪', game.width / 2, footY + 42, {
          font: t.sans(8), color: 'rgba(201,168,106,0.55)', align: 'center',
        });
      }
    },
  };

  GT.pages.login = page;
})(typeof globalThis !== 'undefined' ? globalThis : this);
