// ====== 自绘输入框 + 系统键盘桥接 ======
// 小游戏没有 DOM input：文字来自 wx.showKeyboard 的回调，光标由我们自己画。
// 这里只做「单行、光标固定在末尾」的最小可用实现（账号/密码/角色名足够），
// 密码键盘微信不提供，掩码在渲染层做。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function Field(opts) {
    opts = opts || {};
    this.id = opts.id || 'field';
    this.label = opts.label || '';
    this.placeholder = opts.placeholder || '';
    this.value = opts.value || '';
    this.secure = !!opts.secure;
    this.maxLength = opts.maxLength || 24;
    this.focused = false;
  }

  Field.prototype.display = function () {
    return this.secure ? new Array(Math.min(this.value.length, 32) + 1).join('•') : this.value;
  };

  Field.prototype.setValue = function (v) {
    this.value = String(v == null ? '' : v).slice(0, this.maxLength);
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

  // rect 为「标签 + 输入框」整体高度（建议 54）
  function draw(ctx, game, field, rect, opts) {
    opts = opts || {};
    var th = GT.theme;
    var labelH = field.label ? 16 : 0;
    var boxH = rect.h - labelH;
    var box = { x: rect.x, y: rect.y + labelH, w: rect.w, h: boxH - 4 };

    if (field.label) {
      GT.text.draw(ctx, field.label, rect.x, rect.y + 7, {
        font: th.sans(th.size.tiny), color: th.colors.faint,
      });
    }

    ctx.save();
    ctx.fillStyle = field.focused ? 'rgba(201,168,106,0.07)' : 'rgba(255,255,255,0.03)';
    roundRect(ctx, box.x, box.y, box.w, box.h, 4);
    ctx.fill();
    ctx.strokeStyle = field.focused ? th.colors.gold : th.colors.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    var padX = 10;
    var textY = box.y + box.h / 2;
    var font = th.sans(th.size.body);
    var shown = field.display();
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x + padX, box.y, box.w - padX * 2, box.h);
    ctx.clip();
    if (shown) {
      GT.text.draw(ctx, shown, box.x + padX, textY, { font: font, color: th.colors.text });
    } else if (field.placeholder) {
      GT.text.draw(ctx, field.placeholder, box.x + padX, textY, {
        font: font, color: th.colors.faint,
      });
    }
    // 自绘光标：1.1s 一个呼吸周期，跟系统输入法节奏接近
    if (field.focused) {
      var on = Math.floor(game.now / 550) % 2 === 0;
      if (on) {
        var cx = box.x + padX + GT.text.measure(ctx, shown, font) + 1;
        ctx.fillStyle = th.colors.goldBright;
        ctx.fillRect(cx, box.y + 9, 1.5, box.h - 18);
      }
    }
    ctx.restore();

    game.hit.add({
      id: 'field-' + field.id,
      x: box.x, y: box.y, w: box.w, h: box.h,
      onTap: function () { game.focusField(field); },
    });
    return box;
  }

  GT.input = { Field: Field, draw: draw };
})(typeof globalThis !== 'undefined' ? globalThis : this);
