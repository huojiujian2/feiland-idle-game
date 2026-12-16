// ====== 弹窗栈 + Toast ======
// 规则：
//   1. 弹窗是模态的——打开时吞掉页面触摸，只把事件给最顶层；
//   2. 每帧重新测量并缓存面板矩形，命中按钮用绘制时同一份数据；
//   3. Toast 不阻塞交互，最多同时 3 条，按时间自动淡出。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  var T = function () { return GT.theme; };

  function ModalStack() {
    this.stack = [];
    this.toasts = [];
    this.now = 0;
  }

  ModalStack.prototype.push = function (spec) {
    spec.openAt = this.now;
    spec.id = spec.id || ('modal-' + this.stack.length + '-' + Math.floor(this.now));
    this.stack.push(spec);
    return spec;
  };

  ModalStack.prototype.closeTop = function () {
    var m = this.stack.pop();
    if (m && m.onClose) m.onClose();
    return m;
  };

  ModalStack.prototype.close = function (id) {
    for (var i = this.stack.length - 1; i >= 0; i--) {
      if (this.stack[i].id === id) {
        var m = this.stack.splice(i, 1)[0];
        if (m.onClose) m.onClose();
        return m;
      }
    }
    return null;
  };

  ModalStack.prototype.closeAll = function () {
    while (this.stack.length) this.closeTop();
  };

  ModalStack.prototype.hasModal = function () { return this.stack.length > 0; };

  ModalStack.prototype.toast = function (text, opts) {
    opts = opts || {};
    this.toasts.push({
      text: String(text),
      tone: opts.tone || 'normal',
      life: opts.duration == null ? 2200 : opts.duration,
      age: 0,
    });
    if (this.toasts.length > 3) this.toasts.shift();
  };

  ModalStack.prototype.update = function (dt) {
    this.now += dt;
    for (var i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].age += dt;
      if (this.toasts[i].age >= this.toasts[i].life) this.toasts.splice(i, 1);
    }
  };

  function toastAlpha(t) {
    var fadeIn = 180;
    var fadeOut = 320;
    if (t.age < fadeIn) return t.age / fadeIn;
    if (t.age > t.life - fadeOut) return Math.max(0, (t.life - t.age) / fadeOut);
    return 1;
  }

  ModalStack.prototype.measure = function (ctx, game) {
    var th = T();
    var modal = this.stack[this.stack.length - 1];
    if (!modal) return;
    var maxW = Math.min(324, game.width - 36);
    var pad = 18;
    var innerW = maxW - pad * 2;
    var y = pad;

    var titleH = modal.title ? 26 : 0;
    var subH = modal.subtitle ? 18 : 0;
    var linesH = 0;
    var lines = modal.lines || [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.label != null) linesH += ln.height || 26;
      else {
        var f = th.sans(ln.size || th.size.body);
        var wrapped = GT.text.wrap(ctx, ln.text, innerW, f);
        ln._lines = wrapped;
        linesH += wrapped.length * (ln.lineHeight || 20);
      }
    }
    var bodyH = modal.bodyHeight || 0;
    var btnH = (modal.buttons && modal.buttons.length) ? 44 : 0;
    var gapBody = (linesH || bodyH) ? 12 : 0;
    var totalH = Math.min(game.height - 80, pad * 2 + titleH + subH + linesH + bodyH + gapBody + btnH + 8);

    modal._rect = {
      x: (game.width - maxW) / 2,
      y: Math.max(48, (game.height - totalH) / 2),
      w: maxW,
      h: totalH,
    };
    modal._inner = { x: modal._rect.x + pad, y: modal._rect.y + pad, w: innerW };
    var cursor = modal._rect.y + pad + titleH + subH;
    modal._linesTop = cursor;
    modal._bodyRect = { x: modal._inner.x, y: cursor + linesH + gapBody, w: innerW, h: bodyH };
    modal._btnRect = {
      x: modal._inner.x,
      y: cursor + linesH + gapBody + bodyH + 8,
      w: innerW,
      h: btnH,
    };
  };

  ModalStack.prototype.draw = function (ctx, game) {
    var th = T();
    if (!this.stack.length) {
      this.drawToasts(ctx, game);
      return;
    }
    var top = this.stack[this.stack.length - 1];
    // 遮罩：短时间淡入，避免"闪一下"的生硬感
    var k = Math.min(1, (this.now - top.openAt) / 160);
    ctx.fillStyle = 'rgba(5, 7, 11, ' + (0.72 * k) + ')';
    ctx.fillRect(0, 0, game.width, game.height);

    this.measure(ctx, game);
    var r = top._rect;
    var inner = top._inner;

    ctx.save();
    ctx.fillStyle = th.colors.panel;
    roundRect(ctx, r.x, r.y, r.w, r.h, 6);
    ctx.fill();
    ctx.strokeStyle = th.colors.goldDim;
    ctx.lineWidth = 1;
    ctx.stroke();

    var cursor = r.y + 18;
    if (top.title) {
      GT.text.draw(ctx, top.title, r.x + r.w / 2, cursor + 13, {
        font: th.serif(18, '600'), color: th.colors.goldBright, align: 'center',
      });
      cursor += 26;
    }
    if (top.subtitle) {
      GT.text.draw(ctx, top.subtitle, r.x + r.w / 2, cursor + 9, {
        font: th.sans(th.size.small), color: th.colors.faint, align: 'center',
      });
      cursor += 18;
    }
    // 金色分隔线
    ctx.fillStyle = th.colors.lineSoft;
    ctx.fillRect(inner.x, cursor, inner.w, 1);
    cursor += 12;

    var lines = top.lines || [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.label != null) {
        GT.text.draw(ctx, ln.label, inner.x, cursor + 12, {
          font: th.sans(th.size.body), color: th.colors.sub,
        });
        GT.text.draw(ctx, ln.value, inner.x + inner.w, cursor + 12, {
          font: th.sans(th.size.body, '600'),
          color: ln.color || th.colors.text, align: 'right',
        });
        cursor += ln.height || 26;
      } else {
        var fl = th.sans(ln.size || th.size.body);
        var rows = ln._lines || [];
        for (var j = 0; j < rows.length; j++) {
          GT.text.draw(ctx, rows[j], inner.x, cursor + 10, {
            font: fl, color: ln.color || th.colors.sub,
          });
          cursor += ln.lineHeight || 20;
        }
      }
    }

    if (top.body) {
      cursor += 12;
      top.body(ctx, top._bodyRect, top);
    }

    if (top.buttons && top.buttons.length) {
      var br = top._btnRect;
      var n = top.buttons.length;
      var gap = 8;
      var bw = (br.w - gap * (n - 1)) / n;
      top._btnRects = [];
      for (var b = 0; b < n; b++) {
        var btn = top.buttons[b];
        var bx = br.x + b * (bw + gap);
        var rect = { x: bx, y: br.y, w: bw, h: br.h };
        top._btnRects.push(rect);
        drawModalButton(ctx, rect, btn);
      }
    }
    ctx.restore();
    this.drawToasts(ctx, game);
  };

  function roundRect(ctx, x, y, w, h, r) {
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

  function drawModalButton(ctx, rect, btn) {
    var th = T();
    var primary = btn.tone !== 'ghost';
    ctx.save();
    ctx.fillStyle = primary ? th.colors.gold : 'transparent';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 4);
    if (primary) ctx.fill();
    else {
      ctx.strokeStyle = th.colors.line;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    GT.text.draw(ctx, btn.label, rect.x + rect.w / 2, rect.y + rect.h / 2, {
      font: th.sans(th.size.title, '600'),
      color: primary ? '#1a1408' : th.colors.sub,
      align: 'center',
    });
    ctx.restore();
  }

  ModalStack.prototype.drawToasts = function (ctx, game) {
    var th = T();
    var baseY = game.height - 92;
    for (var i = 0; i < this.toasts.length; i++) {
      var t = this.toasts[i];
      var alpha = toastAlpha(t);
      if (alpha <= 0) continue;
      var f = th.sans(th.size.body);
      var w = Math.min(game.width - 64, GT.text.measure(ctx, t.text, f) + 32);
      var x = (game.width - w) / 2;
      var y = baseY - (this.toasts.length - 1 - i) * 40;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(23, 27, 36, 0.96)';
      roundRect(ctx, x, y, w, 32, 16);
      ctx.fill();
      ctx.strokeStyle = t.tone === 'error' ? th.colors.danger : th.colors.goldDim;
      ctx.lineWidth = 1;
      ctx.stroke();
      GT.text.draw(ctx, t.text, game.width / 2, y + 16, {
        font: f,
        color: t.tone === 'error' ? '#e8b3ad' : th.colors.text,
        align: 'center',
      });
      ctx.restore();
    }
  };

  // 返回 true 表示事件已被弹窗消费
  ModalStack.prototype.onTap = function (x, y) {
    var modal = this.stack[this.stack.length - 1];
    if (!modal) return false;
    var rects = modal._btnRects || [];
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        var btn = modal.buttons[i];
        if (btn.close !== false) this.closeTop();
        if (btn.onTap) btn.onTap(modal);
        return true;
      }
    }
    // 面板内的自定义区域（如区域列表）优先于"点遮罩关闭"
    if (modal.onBodyTap && modal._bodyRect &&
      x >= modal._bodyRect.x && x <= modal._bodyRect.x + modal._bodyRect.w &&
      y >= modal._bodyRect.y && y <= modal._bodyRect.y + modal._bodyRect.h) {
      if (modal.onBodyTap(x, y, modal._bodyRect)) return true;
    }
    if (modal.closable !== false) { this.closeTop(); return true; }
    return true;
  };

  GT.modal = { ModalStack: ModalStack, roundRect: roundRect };
})(typeof globalThis !== 'undefined' ? globalThis : this);
