// ====== 地图页：区域列表 / 战斗日志流式滚动 / 离线收益弹窗 ======
// 轮询：每 5s 打 /view-light（服务端有视图缓存）；日志只做增量合并，用户上滑后不再强制贴底。
// 离线收益只认服务端 offlineSummary，前端不做任何补算。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  GT.pages = GT.pages || {};

  var MAX_LOGS = 120;

  var page = {
    areas: [],
    areasLoaded: false,
    logs: [],
    list: null,
    touching: false,
    lastOfflineKey: '',
    syncFailed: false,

    onEnter: function (game) {
      if (!game.player) { game.go('login'); return; }
      if (!this.list) {
        this.list = new GT.list.VirtualList({ itemHeight: 40, gap: 2, overscan: 2 });
      }
      this.mergeLogs(game.player.logs || []);
      if (!this.areasLoaded) this.loadAreas();
      this.startPoll(game);
    },

    onExit: function (game) {
      game.unschedule('view-light');
    },

    onShow: function (game) {
      if (game.pageId === 'map') this.startPoll(game);
    },

    loadAreas: function () {
      var self = this;
      GT.api.getAreas().then(function (r) {
        if (r.success && r.data) {
          self.areas = r.data;
          self.areasLoaded = true;
        }
      });
    },

    startPoll: function (game) {
      var self = this;
      game.unschedule('view-light');
      game.schedule('view-light', 5000, function () {
        var user = GT.api.getUsername();
        if (!user) return;
        return GT.api.getViewLight(user).then(function (r) {
          if (!r.success || !r.data || !r.data.player) {
            self.syncFailed = true;
            return;
          }
          self.syncFailed = false;
          game.setPlayer(r.data.player);
          self.mergeLogs(r.data.player.logs || []);
          var off = r.data.offlineSummary;
          // 离线收益弹窗：同一次离线只弹一次（用时长做去重键）
          if (off && off.offlineSeconds >= 30) {
            var key = String(off.offlineSeconds) + '|' + (off.expGained || 0);
            if (key !== self.lastOfflineKey) {
              self.lastOfflineKey = key;
              game.showOffline(off);
            }
          }
        });
      });
    },

    logKey: function (entry) {
      return [entry.time, entry.type, entry.text || '',
        entry.monster ? entry.monster.name : '',
        entry.exp || 0, entry.gold || 0, entry.result || ''].join('|');
    },

    mergeLogs: function (incoming) {
      if (!incoming || !incoming.length) return;
      var seen = {};
      for (var i = 0; i < this.logs.length; i++) seen[this.logKey(this.logs[i])] = true;
      var added = 0;
      // 服务端返回的是「新 → 旧」，本地按「旧 → 新」追加，方便贴底跟随
      for (var j = incoming.length - 1; j >= 0; j--) {
        var k = this.logKey(incoming[j]);
        if (seen[k]) continue;
        this.logs.push(incoming[j]);
        seen[k] = true;
        added++;
      }
      if (this.logs.length > MAX_LOGS) this.logs = this.logs.slice(-MAX_LOGS);
      if (added && this.list) this.list.setItems(this.logs);
    },

    areaById: function (id) {
      for (var i = 0; i < this.areas.length; i++) {
        if (this.areas[i].id === id) return this.areas[i];
      }
      return null;
    },

    switchArea: function (game, area) {
      if (game.player && game.player.level < area.minLevel) {
        game.toast('需要 Lv.' + area.minLevel + ' 才能进入' + area.name, { tone: 'error' });
        return;
      }
      GT.api.setArea(GT.api.getUsername(), area.id).then(function (r) {
        if (r.success && r.data) {
          game.setPlayer(r.data);
          game.modal.close('areas');
          game.toast('已移至 ' + area.name);
        } else {
          game.toast(r.message || '切换区域失败', { tone: 'error' });
        }
      });
    },

    openAllAreas: function (game) {
      if (!this.areas.length) {
        game.toast('区域数据加载中…');
        return;
      }
      var self = this;
      var columns = 2;
      var rows = Math.ceil(this.areas.length / columns);
      var rowH = 40;
      var current = this.areaById(game.player.currentArea);
      var modal = game.modal.push({
        id: 'areas',
        title: '全部区域',
        subtitle: '点击卡片切换挂机区域',
        lines: [{ label: '当前区域', value: current ? current.name : '未知' }],
        bodyHeight: rows * rowH,
        body: function (ctx, rect) {
          var t = GT.theme;
          var cellW = (rect.w - 8) / columns;
          for (var i = 0; i < self.areas.length; i++) {
            var a = self.areas[i];
            var col = i % columns;
            var row = Math.floor(i / columns);
            var cx = rect.x + col * (cellW + 8);
            var cy = rect.y + row * rowH;
            var locked = game.player.level < a.minLevel;
            var isCur = a.id === game.player.currentArea;
            ctx.fillStyle = isCur ? 'rgba(201,168,106,0.14)' : 'rgba(255,255,255,0.025)';
            GT.widgets.roundRect(ctx, cx, cy, cellW, rowH - 6, 3);
            ctx.fill();
            ctx.strokeStyle = isCur ? 'rgba(201,168,106,0.5)' : t.colors.lineSoft;
            ctx.lineWidth = 1;
            ctx.stroke();
            GT.text.draw(ctx, a.name, cx + 8, cy + 14, {
              font: t.sans(t.size.small, isCur ? '600' : '400'),
              color: locked ? t.colors.faint : (isCur ? t.colors.goldBright : t.colors.text),
            });
            GT.text.draw(ctx, locked ? 'Lv.' + a.minLevel + ' 解锁' : (isCur ? '挂机中' : 'Lv.' + a.minLevel), cx + 8, cy + 28, {
              font: t.sans(t.size.micro),
              color: locked ? t.colors.faint : (isCur ? t.colors.gold : t.colors.faint),
            });
            if (locked) GT.widgets.glyph(ctx, 'lock', cx + cellW - 14, cy + 20, 10, t.colors.faint);
          }
        },
        onBodyTap: function (x, y, rect) {
          var cellW = (rect.w - 8) / columns;
          var col = Math.floor((x - rect.x) / (cellW + 8));
          var row = Math.floor((y - rect.y) / rowH);
          var idx = row * columns + col;
          if (idx >= 0 && idx < self.areas.length) self.switchArea(game, self.areas[idx]);
          return true;
        },
        buttons: [{ label: '关闭', tone: 'ghost' }],
        closable: true,
      });
      void modal;
    },

    logStyle: function (entry) {
      var t = GT.theme.colors;
      if (entry.type === 'battle') {
        var win = entry.result !== 'lose';
        var name = entry.monster ? entry.monster.name : '未知敌人';
        return {
          title: (win ? '击败 ' : '败于 ') + name,
          color: win ? t.text : t.danger,
          accent: win ? t.goldDim : t.danger,
          meta: win
            ? '经验 +' + (entry.exp || 0) + ' · 金币 +' + (entry.gold || 0) + ' · ' + (entry.rounds || 0) + ' 回合'
            : '生命归零 · 已被迫撤回',
        };
      }
      if (entry.type === 'levelup') {
        return { title: entry.text || '等级提升', color: t.goldBright, accent: t.gold, meta: '灰塔的记载又添一页' };
      }
      if (entry.type === 'milestone' || entry.type === 'achievement') {
        return { title: entry.text || '里程碑达成', color: t.green, accent: t.green, meta: '手札新增记录' };
      }
      if (entry.type === 'job') {
        return { title: entry.text || '职业进阶', color: t.goldBright, accent: t.gold, meta: '职业树已更新' };
      }
      if (String(entry.type).indexOf('genesis') === 0) {
        return { title: entry.text || '创世回响', color: t.purple, accent: t.purple, meta: '来自世界本源的低语' };
      }
      return { title: entry.text || '—', color: t.sub, accent: t.line, meta: '' };
    },

    draw: function (ctx, game) {
      var t = GT.theme;
      var w = GT.widgets;
      var self = this;
      var content = w.frame(ctx, game, { active: 'map' });
      var player = game.player;
      if (!player) {
        GT.text.draw(ctx, '正在展开地图…', game.width / 2, content.y + 60, {
          font: t.serif(14), color: t.colors.sub, align: 'center',
        });
        return;
      }

      var x = content.x;
      var y = content.y;
      var cw = content.w;
      var area = this.areaById(player.currentArea);

      // ---- 1. 当前区域 ----
      var cardH = 84;
      w.panel(ctx, { x: x, y: y, w: cw, h: cardH });
      GT.text.draw(ctx, area ? area.name : (player.areaName || '未知区域'), x + 14, y + 24, {
        font: t.serif(18, '600'), color: t.colors.goldBright,
      });
      // 挂机中：呼吸点
      var pulse = 0.55 + 0.45 * Math.abs(Math.sin(game.now / 620));
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(x + cw - 62, y + 23, 3, 0, Math.PI * 2);
      ctx.fillStyle = t.colors.green;
      ctx.fill();
      ctx.restore();
      GT.text.draw(ctx, '挂机中', x + cw - 14, y + 23, {
        font: t.sans(t.size.tiny), color: t.colors.green, align: 'right',
      });
      var desc = area ? area.desc : '灰塔之外，雾霭未散。';
      GT.text.drawWrapped(ctx, desc, { x: x + 14, y: y + 34, w: cw - 28 }, {
        font: t.sans(t.size.small), color: t.colors.sub, lineHeight: 16, maxLines: 2,
      });
      if (area) {
        GT.text.draw(ctx, 'Lv.' + area.minLevel + ' 起 · ' + (area.monsters || []).join(' / '), x + 14, y + 70, {
          font: t.sans(t.size.micro), color: t.colors.faint,
        });
      }

      // ---- 2. 区域网格 ----
      y += cardH + 12;
      w.sectionTitle(ctx, '区域', x, y + 4, { w: cw });
      GT.text.draw(ctx, '全部区域 ›', x + cw, y + 4, {
        font: t.sans(t.size.tiny), color: t.colors.gold, align: 'right',
      });
      game.hit.add({
        id: 'all-areas', x: x + cw - 84, y: y - 8, w: 84, h: 24,
        onTap: function () { self.openAllAreas(game); },
      });
      y += 16;

      var sorted = this.areas.slice().sort(function (a, b) { return a.minLevel - b.minLevel; });
      var idx = 0;
      for (var i = 0; i < sorted.length; i++) if (sorted[i].id === player.currentArea) idx = i;
      var start = Math.max(0, Math.min(idx - 1, sorted.length - 4));
      var show = sorted.slice(start, start + 4);
      var gridRect = { x: x, y: y, w: cw, h: 112 };
      var cells = GT.layout.grid(gridRect, { columns: 2, gap: 8, count: Math.max(1, show.length), cellHeight: 52 });
      for (var g = 0; g < show.length; g++) {
        (function (a, rect) {
          var locked = player.level < a.minLevel;
          var isCur = a.id === player.currentArea;
          ctx.fillStyle = isCur ? 'rgba(201,168,106,0.10)' : 'rgba(255,255,255,0.025)';
          w.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 3);
          ctx.fill();
          ctx.strokeStyle = isCur ? 'rgba(201,168,106,0.45)' : t.colors.lineSoft;
          ctx.lineWidth = 1;
          ctx.stroke();
          GT.text.draw(ctx, a.name, rect.x + 10, rect.y + 18, {
            font: t.sans(t.size.body, isCur ? '600' : '400'),
            color: locked ? t.colors.faint : (isCur ? t.colors.goldBright : t.colors.text),
          });
          GT.text.draw(ctx, locked ? 'Lv.' + a.minLevel + ' 解锁' : (isCur ? '正在挂机' : '点击前往'), rect.x + 10, rect.y + 35, {
            font: t.sans(t.size.micro),
            color: locked ? t.colors.faint : (isCur ? t.colors.gold : t.colors.faint),
          });
          if (locked) {
            w.glyph(ctx, 'lock', rect.x + rect.w - 16, rect.y + 26, 11, t.colors.faint);
          } else if (!isCur) {
            w.glyph(ctx, 'map', rect.x + rect.w - 16, rect.y + 26, 11, t.colors.goldDim);
          }
          game.hit.add({
            id: 'area-' + a.id, x: rect.x, y: rect.y, w: rect.w, h: rect.h,
            onTap: function () { self.switchArea(game, a); },
          });
        })(show[g], cells[g]);
      }

      // ---- 3. 战斗日志（虚拟滚动） ----
      y += 112 + 12;
      var logPanel = { x: x, y: y, w: cw, h: Math.max(140, content.y + content.h - y) };
      w.panel(ctx, logPanel);
      GT.text.draw(ctx, '战斗日志', x + 14, y + 20, {
        font: t.sans(t.size.small, '600'), color: t.colors.text,
      });
      GT.text.draw(ctx, this.syncFailed ? '连接中断' : '实时 · 5s', x + cw - 14, y + 20, {
        font: t.sans(t.size.micro),
        color: this.syncFailed ? t.colors.danger : t.colors.faint,
        align: 'right',
      });
      w.hairline(ctx, x + 1, y + 32, cw - 2, t.colors.lineSoft);

      if (!this.list) {
        this.list = new GT.list.VirtualList({ itemHeight: 40, gap: 2, overscan: 2 });
      }
      var listRect = { x: x + 8, y: y + 36, w: cw - 16, h: logPanel.h - 42 };
      this.list.setRect(listRect);

      ctx.save();
      ctx.beginPath();
      ctx.rect(listRect.x, listRect.y, listRect.w, listRect.h);
      ctx.clip();
      if (!this.logs.length) {
        GT.text.draw(ctx, '灰塔尚未记录战斗，稍候…', listRect.x + listRect.w / 2, listRect.y + 40, {
          font: t.sans(t.size.small), color: t.colors.faint, align: 'center',
        });
      }
      this.list.draw(ctx, function (entry, i, rect) {
        var st = self.logStyle(entry);
        if (i % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.018)';
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        }
        ctx.fillStyle = st.accent;
        ctx.fillRect(rect.x, rect.y + 7, 2, rect.h - 14);
        GT.text.draw(ctx, st.title, rect.x + 9, rect.y + 14, {
          font: t.sans(t.size.small, '500'), color: st.color,
        });
        GT.text.draw(ctx, GT.fmt.clock(entry.time), rect.x + rect.w - 2, rect.y + 13, {
          font: t.sans(t.size.micro), color: t.colors.faint, align: 'right',
        });
        GT.text.draw(ctx, GT.text.ellipsis(ctx, st.meta, rect.w - 14, t.sans(t.size.micro)), rect.x + 9, rect.y + 29, {
          font: t.sans(t.size.micro), color: t.colors.faint,
        });
      });
      ctx.restore();
      this.list.drawScrollbar(ctx);

      // 底部提示：仅当日志不足一屏时显示
      if (this.logs.length < 6) {
        GT.text.draw(ctx, '日志会随着挂机持续写入手札', x + cw / 2, logPanel.y + logPanel.h - 14, {
          font: t.sans(t.size.micro), color: 'rgba(154,164,180,0.45)', align: 'center',
        });
      }
    },

    onTouchStart: function (x, y) {
      if (this.list && GT.layout.contains(this.list.rect, x, y)) {
        this.touching = true;
        this.list.touchStart(y, Date.now());
      }
    },

    onTouchMove: function (x, y) {
      if (this.touching) this.list.touchMove(y, Date.now());
    },

    onTouchEnd: function () {
      if (this.touching) {
        this.list.touchEnd();
        this.touching = false;
      }
    },

    update: function (dt) {
      if (this.list) this.list.update(dt);
    },
  };

  GT.pages.map = page;
})(typeof globalThis !== 'undefined' ? globalThis : this);
