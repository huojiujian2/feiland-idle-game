// ====== 角色页：属性 / 等级 / 装备格 / 加点入口 ======
// 数据来源：登录返回的 playerView + 每 10s 的 /view-light 轮询（只读，不触发服务端结算）。
// 加点走 /api/player/:u/attributes，成功与否完全以服务端返回为准。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  GT.pages = GT.pages || {};

  var ATTRS = [
    { id: 'atk', name: '攻击' },
    { id: 'def', name: '防御' },
    { id: 'hp', name: '体魄' },
    { id: 'agi', name: '敏捷' },
  ];

  var page = {
    pending: null,
    lastSync: 0,
    syncFailed: false,
    scrollY: 0,
    contentH: 686,
    dragY: 0,
    dragging: false,

    onEnter: function (game) {
      if (!game.player) { game.go('login'); return; }
      this.startPoll(game);
    },

    onExit: function (game) {
      game.unschedule('view-light');
    },

    onShow: function (game) {
      // 后台切回：立刻补一次（Game 已把 timers.last 置 0）
      if (game.pageId === 'character') this.startPoll(game);
    },

    startPoll: function (game) {
      var self = this;
      game.unschedule('view-light');
      game.schedule('view-light', 10000, function () {
        var user = GT.api.getUsername();
        if (!user) return;
        return GT.api.getViewLight(user).then(function (r) {
          if (r.success && r.data && r.data.player) {
            game.setPlayer(r.data.player);
            self.lastSync = Date.now();
            self.syncFailed = false;
          } else {
            self.syncFailed = true;
          }
        });
      });
    },

    openAlloc: function (game) {
      var player = game.player;
      if (!player) return;
      if (!player.attrPoints) {
        game.toast('暂无可分配的属性点');
        return;
      }
      var self = this;
      this.pending = { atk: 0, def: 0, hp: 0, agi: 0 };
      var used = function () {
        return self.pending.atk + self.pending.def + self.pending.hp + self.pending.agi;
      };
      var left = function () { return Math.max(0, player.attrPoints - used()); };

      var modal = game.modal.push({
        id: 'alloc',
        title: '分配属性点',
        subtitle: '点按属性行 +1，确认后由服务器结算',
        lines: [{ label: '剩余点数', value: String(player.attrPoints), color: GT.theme.colors.gold }],
        bodyHeight: ATTRS.length * 38,
        body: function (ctx, rect) {
          var t = GT.theme;
          for (var i = 0; i < ATTRS.length; i++) {
            var a = ATTRS[i];
            var ry = rect.y + i * 38;
            var canAdd = left() > 0;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent';
            ctx.fillRect(rect.x, ry, rect.w, 36);
            GT.text.draw(ctx, a.name, rect.x + 8, ry + 18, {
              font: t.sans(t.size.body), color: t.colors.text,
            });
            GT.text.draw(ctx, String(player.attributes[a.id]), rect.x + 62, ry + 18, {
              font: t.sans(t.size.body, '600'), color: t.colors.goldBright,
            });
            GT.text.draw(ctx, '总 ' + (player.totalStats ? player.totalStats[a.id] : player.attributes[a.id]), rect.x + 112, ry + 18, {
              font: t.sans(t.size.tiny), color: t.colors.faint,
            });
            if (self.pending[a.id]) {
              GT.text.draw(ctx, '+' + self.pending[a.id], rect.x + rect.w - 52, ry + 18, {
                font: t.sans(t.size.body, '600'), color: t.colors.green, align: 'right',
              });
            }
            ctx.strokeStyle = canAdd ? t.colors.goldDim : t.colors.lineSoft;
            ctx.lineWidth = 1;
            GT.widgets.roundRect(ctx, rect.x + rect.w - 40, ry + 8, 32, 22, 3);
            ctx.stroke();
            GT.text.draw(ctx, '＋1', rect.x + rect.w - 24, ry + 19, {
              font: t.sans(t.size.small, '600'),
              color: canAdd ? t.colors.goldBright : t.colors.faint,
              align: 'center',
            });
          }
        },
        onBodyTap: function (x, y, rect) {
          var idx = Math.floor((y - rect.y) / 38);
          if (idx < 0 || idx >= ATTRS.length) return false;
          if (left() <= 0) { game.toast('属性点已分配完'); return true; }
          self.pending[ATTRS[idx].id] += 1;
          modal.lines[0].value = String(left());
          return true;
        },
        buttons: [
          { label: '取消', tone: 'ghost' },
          {
            label: '确认加点',
            close: false,
            onTap: function (m) {
              var total = used();
              if (!total) { game.toast('请先选择要加的属性'); return; }
              GT.api.allocate(GT.api.getUsername(), self.pending).then(function (r) {
                if (r.success && r.data) {
                  game.setPlayer(r.data);
                  game.modal.close(m.id);
                  game.toast('加点成功 · 服务器已结算');
                } else {
                  game.toast(r.message || '加点失败', { tone: 'error' });
                }
              });
            },
          },
        ],
        closable: true,
      });
      modal.lines[0].value = String(left());
    },

    draw: function (ctx, game) {
      var t = GT.theme;
      var w = GT.widgets;
      var self = this;
      var content = w.frame(ctx, game, { active: 'character' });
      var player = game.player;
      if (!player) {
        GT.text.draw(ctx, '正在读取手札…', game.width / 2, content.y + 60, {
          font: t.serif(14), color: t.colors.sub, align: 'center',
        });
        return;
      }

      var x = content.x;
      var cw = content.w;
      // 小屏（如 320×568）内容会超过一屏：整块内容可纵向拖动，裁剪区域只在内容区
      var maxScroll = Math.max(0, this.contentH - content.h);
      this.viewH = content.h;
      this.contentTop = content.y;
      this.scrollY = Math.max(0, Math.min(maxScroll, this.scrollY));
      ctx.save();
      ctx.beginPath();
      ctx.rect(content.x, content.y - 1, content.w, content.h + 2);
      ctx.clip();
      var y = content.y - this.scrollY;

      // ---- 1. 角色头部 ----
      var heroH = 92;
      w.panel(ctx, { x: x, y: y, w: cw, h: heroH });
      var cx = x + 44;
      var cy = y + heroH / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(201,168,106,0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(201,168,106,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 29, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(201,168,106,0.18)';
      ctx.stroke();
      ctx.restore();
      var initial = (player.name || player.username || '?').charAt(0);
      GT.text.draw(ctx, initial, cx, cy + 1, {
        font: t.serif(22, '600'), color: t.colors.goldBright, align: 'center',
      });

      GT.text.draw(ctx, player.name || player.username, x + 82, y + 28, {
        font: t.serif(17, '600'), color: t.colors.text,
      });
      var raceName = player.raceInfo && player.raceInfo.current ? player.raceInfo.current.name : '';
      var jobName = player.jobInfo ? player.jobInfo.pathName : (player.job || '见习者');
      GT.text.draw(ctx, raceName + ' · ' + jobName, x + 82, y + 48, {
        font: t.sans(t.size.small), color: t.colors.sub,
      });
      GT.text.draw(ctx, 'Lv.' + player.level + ' · ' + (player.areaName || '未知之地'), x + 82, y + 67, {
        font: t.sans(t.size.tiny), color: t.colors.faint,
      });

      // 战力：右侧描边数字
      GT.text.draw(ctx, '战力', x + cw - 16, y + 26, {
        font: t.sans(t.size.tiny), color: t.colors.faint, align: 'right',
      });
      GT.text.draw(ctx, GT.fmt.num(player.powerScore || 0), x + cw - 16, y + 45, {
        font: t.serif(19, '600'), color: t.colors.gold, align: 'right',
      });
      GT.text.draw(ctx, '击杀 ' + GT.fmt.short(player.killCount || 0), x + cw - 16, y + 66, {
        font: t.sans(t.size.micro), color: t.colors.faint, align: 'right',
      });

      // ---- 2. 经验 / 生命 / 法力 ----
      y += heroH + 10;
      var vitalH = 104;
      w.panel(ctx, { x: x, y: y, w: cw, h: vitalH });
      var bx = x + 14;
      var bw = cw - 28;
      w.bar(ctx, { x: bx, y: y + 10, w: bw }, {
        label: '经验', value: player.exp, max: player.expNeeded || 1,
        color: t.colors.blue,
        valueText: GT.fmt.num(player.exp) + ' / ' + GT.fmt.num(player.expNeeded || 0),
        valueColor: t.colors.blue,
      });
      w.bar(ctx, { x: bx, y: y + 40, w: bw }, {
        label: '生命', value: player.hp, max: player.maxHp || 1,
        color: t.colors.danger,
        valueText: GT.fmt.num(player.hp) + ' / ' + GT.fmt.num(player.maxHp || 0),
        valueColor: '#d99a93',
      });
      w.bar(ctx, { x: bx, y: y + 70, w: bw }, {
        label: '法力', value: player.mp, max: player.maxMp || 1,
        color: '#5f87b0',
        valueText: GT.fmt.num(player.mp) + ' / ' + GT.fmt.num(player.maxMp || 0),
        valueColor: '#93b3d4',
      });

      // ---- 3. 属性 + 加点 ----
      y += vitalH + 10;
      var attrH = 200;
      w.panel(ctx, { x: x, y: y, w: cw, h: attrH });
      w.sectionTitle(ctx, '属性', x + 14, y + 20, { w: cw - 28 });
      if (player.attrPoints > 0) {
        var badgeText = '可分配 ' + player.attrPoints;
        var badgeW = GT.text.measure(ctx, badgeText, t.sans(t.size.micro, '500')) + 12;
        w.badge(ctx, x + cw - 16 - badgeW, y + 20, badgeText, {
          fill: 'rgba(116,177,131,0.16)', color: t.colors.green,
        });
      }

      var cells = GT.layout.grid({ x: x + 12, y: y + 34, w: cw - 24, h: 96 }, {
        columns: 2, gap: 8, count: 4, cellHeight: 44,
      });
      for (var i = 0; i < ATTRS.length; i++) {
        var a = ATTRS[i];
        var c = cells[i];
        (function (attr, rect) {
          ctx.fillStyle = 'rgba(255,255,255,0.025)';
          w.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 3);
          ctx.fill();
          ctx.strokeStyle = t.colors.lineSoft;
          ctx.lineWidth = 1;
          ctx.stroke();
          GT.text.draw(ctx, attr.name, rect.x + 10, rect.y + 15, {
            font: t.sans(t.size.tiny), color: t.colors.sub,
          });
          GT.text.draw(ctx, String(player.attributes[attr.id]), rect.x + 10, rect.y + 31, {
            font: t.sans(15, '600'), color: t.colors.text,
          });
          var total = player.totalStats ? player.totalStats[attr.id] : null;
          if (total != null) {
            GT.text.draw(ctx, '总 ' + total, rect.x + rect.w - 10, rect.y + 31, {
              font: t.sans(t.size.micro), color: t.colors.goldDim, align: 'right',
            });
          }
        })(a, c);
      }

      var btnRect = { x: x + 14, y: y + attrH - 56, w: cw - 28, h: 42 };
      w.button(ctx, game, btnRect, {
        id: 'open-alloc',
        label: player.attrPoints > 0 ? '分配属性点（' + player.attrPoints + '）' : '暂无可用属性点',
        tone: player.attrPoints > 0 ? 'primary' : 'ghost',
        disabled: !player.attrPoints,
        onTap: function () { self.openAlloc(game); },
      });

      // ---- 4. 装备格 ----
      y += attrH + 10;
      var eqH = 120;
      w.panel(ctx, { x: x, y: y, w: cw, h: eqH });
      w.sectionTitle(ctx, '装备', x + 14, y + 20, { w: cw - 28, right: '3 个槽位' });
      var slots = [
        { id: 'weapon', name: '武器', icon: 'sword' },
        { id: 'armor', name: '护甲', icon: 'shield' },
        { id: 'accessory', name: '饰品', icon: 'ring' },
      ];
      var eqRect = { x: x + 12, y: y + 32, w: cw - 24, h: 76 };
      var eqCells = GT.layout.grid(eqRect, { columns: 3, gap: 8, count: 3, cellHeight: 76 });
      for (var s = 0; s < slots.length; s++) {
        var slot = slots[s];
        var r = eqCells[s];
        var item = player.equipped ? player.equipped[slot.id] : null;
        ctx.fillStyle = 'rgba(255,255,255,0.025)';
        w.roundRect(ctx, r.x, r.y, r.w, r.h, 3);
        ctx.fill();
        ctx.strokeStyle = item ? 'rgba(201,168,106,0.35)' : t.colors.lineSoft;
        ctx.lineWidth = 1;
        ctx.stroke();
        w.glyph(ctx, slot.icon, r.x + r.w / 2, r.y + 24, 18, item ? t.colors.gold : t.colors.faint);
        GT.text.draw(ctx, slot.name, r.x + r.w / 2, r.y + 48, {
          font: t.sans(t.size.micro), color: t.colors.faint, align: 'center',
        });
        var itemName = item ? (item.name || '装备') : '空';
        GT.text.draw(ctx, GT.text.ellipsis(ctx, itemName, r.w - 8, t.sans(t.size.small)), r.x + r.w / 2, r.y + 64, {
          font: t.sans(t.size.small), color: item ? t.colors.text : t.colors.faint, align: 'center',
        });
      }

      // ---- 5. 手札摘要 ----
      y += eqH + 10;
      var sumH = 104;
      w.panel(ctx, { x: x, y: y, w: cw, h: sumH });
      w.sectionTitle(ctx, '手札摘要', x + 14, y + 20, { w: cw - 28 });
      var facts = [
        { k: '技能点', v: String(player.skillPoints || 0) },
        { k: '击杀总数', v: GT.fmt.short(player.killCount || 0) },
        { k: '首领击杀', v: GT.fmt.short(player.bossKills || 0) },
        { k: '转生次数', v: String(player.reincarnation || 0) },
        { k: '种族阶段', v: player.raceStage != null ? '第 ' + (player.raceStage + 1) + ' 阶' : '—' },
        { k: '当前称号', v: player.currentTitle || '无' },
      ];
      var factRect = { x: x + 12, y: y + 30, w: cw - 24, h: 64 };
      var factCells = GT.layout.grid(factRect, { columns: 3, gap: 6, count: 6, cellHeight: 32 });
      for (var f = 0; f < facts.length; f++) {
        var fc = factCells[f];
        GT.text.draw(ctx, facts[f].k, fc.x + 2, fc.y + 10, {
          font: t.sans(t.size.micro), color: t.colors.faint,
        });
        GT.text.draw(ctx, GT.text.ellipsis(ctx, facts[f].v, fc.w - 4, t.sans(t.size.body, '600')), fc.x + 2, fc.y + 24, {
          font: t.sans(t.size.body, '600'), color: t.colors.text,
        });
      }

      // ---- 6. 同步状态 ----
      var footY = y + sumH + 18;
      GT.text.draw(ctx, this.syncFailed ? '与灰塔的连接中断，正在重试…' : '每 10 秒与灰塔同步 · view-light', content.x, footY, {
        font: t.sans(t.size.micro),
        color: this.syncFailed ? t.colors.danger : t.colors.faint,
      });
      GT.text.draw(ctx, '灰塔手札 v0.1.0', content.x + content.w, footY, {
        font: t.sans(t.size.micro), color: 'rgba(154,164,180,0.4)', align: 'right',
      });
      ctx.restore();

      // 内容超出时给一条细滚动条，让"还能往下拖"这件事可见
      if (maxScroll > 0) {
        var trackH = content.h;
        var barH = Math.max(28, trackH * (trackH / this.contentH));
        var barY = content.y + (trackH - barH) * (this.scrollY / maxScroll);
        ctx.fillStyle = 'rgba(201,168,106,0.3)';
        ctx.fillRect(content.x + content.w + 6, barY, 2, barH);
      }
    },

    onTouchStart: function (x, y) {
      if (!this.viewH || y < this.contentTop || y > this.contentTop + this.viewH) return;
      this.dragging = true;
      this.dragY = y;
    },

    onTouchMove: function (x, y) {
      if (!this.dragging) return;
      var dy = this.dragY - y;
      this.dragY = y;
      this.scrollY = Math.max(0, Math.min(this.contentH - (this.viewH || this.contentH), this.scrollY + dy));
    },

    onTouchEnd: function () {
      this.dragging = false;
    },
  };

  GT.pages.character = page;
})(typeof globalThis !== 'undefined' ? globalThis : this);
