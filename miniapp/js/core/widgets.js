// ====== 基础控件：屏幕骨架 / 面板 / 按钮 / 进度条 / 徽标 / 矢量小图标 ======
// 全部用 Canvas 矢量绘制，不依赖位图资源，因此不需要素材授权说明；
// 唯一的外部依赖是系统字体（微信端用系统默认字体，H5 验证壳用 Noto）。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function th() { return GT.theme; }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r || 0, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawBackground(ctx, game) {
    var t = th();
    var g = ctx.createLinearGradient(0, 0, game.width * 0.4, game.height);
    g.addColorStop(0, t.colors.bg1);
    g.addColorStop(0.55, t.colors.bg0);
    g.addColorStop(1, '#080a0e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, game.width, game.height);

    // 背景「灰塔」剪影：右侧一座细长的塔，纯装饰
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#0e1219';
    var bx = game.width - 96;
    var baseY = game.height * 0.78;
    ctx.fillRect(bx, baseY - 150, 62, 150);
    ctx.fillRect(bx + 12, baseY - 186, 38, 40);
    ctx.beginPath();
    ctx.moveTo(bx + 4, baseY - 186);
    ctx.lineTo(bx + 31, baseY - 226);
    ctx.lineTo(bx + 58, baseY - 186);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(201,168,106,0.10)';
    ctx.fillRect(bx + 27, baseY - 128, 8, 14);
    ctx.fillRect(bx + 27, baseY - 92, 8, 14);
    ctx.fillRect(bx + 27, baseY - 56, 8, 14);
    ctx.restore();
  }

  // 页头：字标 + 右侧等级/金币
  function drawHeader(ctx, game, opts) {
    var t = th();
    var top = game.safeTop;
    var h = t.headerHeight;
    GT.text.draw(ctx, '灰塔手札', 16, top + 19, {
      font: t.serif(20, '600'), color: t.colors.goldBright,
    });
    GT.text.draw(ctx, 'GREY TOWER NOTES', 16, top + 34, {
      font: t.sans(7.5, '500'), color: t.colors.goldDim,
    });

    if (game.player) {
      var p = game.player;
      GT.text.draw(ctx, 'Lv.' + p.level, game.width - 16, top + 17, {
        font: t.sans(t.size.title, '600'), color: t.colors.gold, align: 'right',
      });
      GT.text.draw(ctx, GT.fmt.num(p.gold) + ' 金币', game.width - 16, top + 33, {
        font: t.sans(t.size.tiny), color: t.colors.sub, align: 'right',
      });
    } else {
      GT.text.draw(ctx, '未登录', game.width - 16, top + 24, {
        font: t.sans(t.size.small), color: t.colors.faint, align: 'right',
      });
    }

    var lg = ctx.createLinearGradient(16, 0, game.width - 16, 0);
    lg.addColorStop(0, 'rgba(201,168,106,0.55)');
    lg.addColorStop(0.5, 'rgba(201,168,106,0.18)');
    lg.addColorStop(1, 'rgba(201,168,106,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(16, top + h - 1, game.width - 32, 1);
    return top + h;
  }

  function drawTabBar(ctx, game, active) {
    var t = th();
    var y = game.height - t.tabBarHeight - game.safeBottom;
    ctx.fillStyle = 'rgba(11,13,18,0.92)';
    ctx.fillRect(0, y, game.width, t.tabBarHeight + game.safeBottom);
    ctx.fillStyle = t.colors.lineSoft;
    ctx.fillRect(0, y, game.width, 1);

    var tabs = [
      { id: 'character', label: '角色' },
      { id: 'map', label: '地图' },
    ];
    var half = game.width / 2;
    for (var i = 0; i < tabs.length; i++) {
      var cx = half * i + half / 2;
      var isActive = tabs[i].id === active;
      if (isActive) {
        ctx.fillStyle = t.colors.gold;
        ctx.fillRect(cx - 10, y + 1, 20, 2);
      }
      GT.text.draw(ctx, tabs[i].label, cx, y + 27, {
        font: t.serif(14, isActive ? '600' : '400'),
        color: isActive ? t.colors.goldBright : t.colors.faint,
        align: 'center',
      });
      (function (id) {
        game.hit.add({
          id: 'tab-' + id, x: half * i, y: y, w: half, h: t.tabBarHeight,
          onTap: function () { game.go(id); },
        });
      })(tabs[i].id);
    }
    return y;
  }

  // 页面骨架：背景 + 页头 + Tab，返回内容区矩形
  function frame(ctx, game, opts) {
    opts = opts || {};
    var t = th();
    drawBackground(ctx, game);
    var headerBottom = drawHeader(ctx, game, opts);
    var tabTop = drawTabBar(ctx, game, opts.active);
    var top = headerBottom + 10;
    return {
      x: 16, y: top, w: game.width - 32,
      h: Math.max(0, tabTop - top - 10),
    };
  }

  function panel(ctx, rect, opts) {
    opts = opts || {};
    var t = th();
    ctx.save();
    ctx.fillStyle = opts.fill || 'rgba(23,27,36,0.88)';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, opts.radius == null ? 4 : opts.radius);
    ctx.fill();
    ctx.strokeStyle = opts.stroke || t.colors.lineSoft;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    return rect;
  }

  function sectionTitle(ctx, text, x, y, opts) {
    opts = opts || {};
    var t = th();
    ctx.fillStyle = t.colors.gold;
    ctx.fillRect(x, y - 4, 2, 9);
    GT.text.draw(ctx, text, x + 8, y, {
      font: t.sans(t.size.small, '600'), color: opts.color || t.colors.text,
    });
    if (opts.right) {
      GT.text.draw(ctx, opts.right, x + (opts.w || 0) - 0, y, {
        font: t.sans(t.size.tiny), color: t.colors.faint, align: 'right',
      });
    }
  }

  function button(ctx, game, rect, opts) {
    opts = opts || {};
    var t = th();
    var tone = opts.tone || 'primary';
    var disabled = !!opts.disabled;
    var pressed = game.pressedId && game.pressedId === opts.id;
    ctx.save();
    if (tone === 'primary') {
      var g = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
      g.addColorStop(0, disabled ? '#4a4335' : (pressed ? '#b08f52' : '#d8b673'));
      g.addColorStop(1, disabled ? '#3a342a' : (pressed ? '#8f7442' : '#b3915a'));
      ctx.fillStyle = g;
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 3);
      ctx.fill();
    } else {
      ctx.fillStyle = pressed ? 'rgba(201,168,106,0.14)' : 'rgba(255,255,255,0.03)';
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 3);
      ctx.fill();
      ctx.strokeStyle = disabled ? t.colors.lineSoft : t.colors.goldDim;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    GT.text.draw(ctx, opts.label, rect.x + rect.w / 2, rect.y + rect.h / 2 + (opts.sub ? -6 : 0), {
      font: t.sans(opts.size || t.size.title, '600'),
      color: disabled ? t.colors.faint : (tone === 'primary' ? '#1b1509' : t.colors.goldBright),
      align: 'center',
    });
    if (opts.sub) {
      GT.text.draw(ctx, opts.sub, rect.x + rect.w / 2, rect.y + rect.h / 2 + 10, {
        font: t.sans(t.size.micro),
        color: tone === 'primary' ? 'rgba(27,21,9,0.65)' : t.colors.faint,
        align: 'center',
      });
    }
    ctx.restore();
    if (!disabled && opts.onTap) {
      game.hit.add({
        id: opts.id || ('btn-' + opts.label),
        x: rect.x, y: rect.y, w: rect.w, h: rect.h,
        onTap: opts.onTap,
        onDown: function () { game.pressedId = opts.id; },
      });
    }
    return rect;
  }

  // 进度条：label 左、数值右，条在下
  function bar(ctx, rect, opts) {
    opts = opts || {};
    var t = th();
    var ratio = GT.fmt.pct(opts.value || 0, opts.max || 1);
    var labelH = opts.label ? 14 : 0;
    if (opts.label) {
      GT.text.draw(ctx, opts.label, rect.x, rect.y + 6, {
        font: t.sans(t.size.tiny), color: t.colors.sub,
      });
      if (opts.valueText) {
        GT.text.draw(ctx, opts.valueText, rect.x + rect.w, rect.y + 6, {
          font: t.sans(t.size.tiny), color: opts.valueColor || t.colors.sub, align: 'right',
        });
      }
    }
    var bh = opts.height || 6;
    var by = rect.y + labelH + 2;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, rect.x, by, rect.w, bh, bh / 2);
    ctx.fill();
    if (ratio > 0) {
      ctx.fillStyle = opts.color || t.colors.gold;
      roundRect(ctx, rect.x, by, Math.max(2, rect.w * ratio), bh, bh / 2);
      ctx.fill();
    }
    return labelH + bh + 2;
  }

  function badge(ctx, x, y, text, opts) {
    opts = opts || {};
    var t = th();
    var f = t.sans(t.size.micro, '500');
    var w = GT.text.measure(ctx, text, f) + 12;
    var h = 16;
    ctx.save();
    ctx.fillStyle = opts.fill || 'rgba(201,168,106,0.14)';
    roundRect(ctx, x, y - h / 2, w, h, 8);
    ctx.fill();
    GT.text.draw(ctx, text, x + w / 2, y, {
      font: f, color: opts.color || t.colors.gold, align: 'center',
    });
    ctx.restore();
    return w;
  }

  // 简单矢量图标：装备格/区域卡用，避免引入图标字体
  function glyph(ctx, name, cx, cy, size, color) {
    var t = th();
    ctx.save();
    ctx.strokeStyle = color || t.colors.gold;
    ctx.fillStyle = color || t.colors.gold;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    var s = size / 2;
    if (name === 'sword') {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.6, cy + s * 0.7);
      ctx.lineTo(cx + s * 0.55, cy - s * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.15, cy - s * 0.75);
      ctx.lineTo(cx + s * 0.75, cy - s * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.75, cy + s * 0.25);
      ctx.lineTo(cx - s * 0.2, cy + s * 0.8);
      ctx.stroke();
    } else if (name === 'shield') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.85);
      ctx.lineTo(cx + s * 0.72, cy - s * 0.5);
      ctx.lineTo(cx + s * 0.6, cy + s * 0.35);
      ctx.lineTo(cx, cy + s * 0.9);
      ctx.lineTo(cx - s * 0.6, cy + s * 0.35);
      ctx.lineTo(cx - s * 0.72, cy - s * 0.5);
      ctx.closePath();
      ctx.stroke();
    } else if (name === 'ring') {
      ctx.beginPath();
      ctx.arc(cx, cy + s * 0.15, s * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.3, cy - s * 0.45);
      ctx.lineTo(cx, cy - s * 0.95);
      ctx.lineTo(cx + s * 0.3, cy - s * 0.45);
      ctx.closePath();
      ctx.stroke();
    } else if (name === 'lock') {
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.15, s * 0.4, Math.PI, 0);
      ctx.stroke();
      roundRect(ctx, cx - s * 0.6, cy - s * 0.1, s * 1.2, s * 0.95, 1.5);
      ctx.stroke();
    } else if (name === 'map') {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.8, cy - s * 0.5);
      ctx.lineTo(cx - s * 0.2, cy - s * 0.75);
      ctx.lineTo(cx + s * 0.3, cy - s * 0.45);
      ctx.lineTo(cx + s * 0.8, cy - s * 0.7);
      ctx.lineTo(cx + s * 0.8, cy + s * 0.55);
      ctx.lineTo(cx + s * 0.3, cy + s * 0.8);
      ctx.lineTo(cx - s * 0.2, cy + s * 0.5);
      ctx.lineTo(cx - s * 0.8, cy + s * 0.75);
      ctx.closePath();
      ctx.stroke();
    } else if (name === 'dot') {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function hairline(ctx, x, y, w, color) {
    ctx.fillStyle = color || th().colors.lineSoft;
    ctx.fillRect(x, y, w, 1);
  }

  GT.widgets = {
    roundRect: roundRect,
    drawBackground: drawBackground,
    drawHeader: drawHeader,
    drawTabBar: drawTabBar,
    frame: frame,
    panel: panel,
    sectionTitle: sectionTitle,
    button: button,
    bar: bar,
    badge: badge,
    glyph: glyph,
    hairline: hairline,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
