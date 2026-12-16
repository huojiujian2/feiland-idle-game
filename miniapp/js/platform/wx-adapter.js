// ====== 微信小游戏平台适配器 ======
// 宿主能力（canvas / 触摸 / 键盘 / 网络 / 存储 / 前后台 / wx.login）全部收敛在这里，
// 内核与页面只认 platform 接口，因此同一份 js/ 也能跑在浏览器验证壳里。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  GT.platform = GT.platform || {};

  function createWxPlatform() {
    var info = wx.getSystemInfoSync();
    var canvas = wx.createCanvas();
    var ctx = canvas.getContext('2d');
    var screenW = info.windowWidth || info.screenWidth || 375;
    var screenH = info.windowHeight || info.screenHeight || 667;
    var safe = info.safeArea || null;
    var safeTop = safe && safe.top ? Math.max(0, safe.top) : (info.statusBarHeight || 0);
    var safeBottom = safe ? Math.max(0, screenH - safe.bottom) : 0;

    var keyboardHandlers = null;
    var keyboardBound = false;

    function bindKeyboard() {
      if (keyboardBound) return;
      keyboardBound = true;
      wx.onKeyboardInput(function (res) {
        if (keyboardHandlers && keyboardHandlers.onInput) keyboardHandlers.onInput(res.value);
      });
      wx.onKeyboardConfirm(function (res) {
        var h = keyboardHandlers;
        keyboardHandlers = null;
        if (h && h.onConfirm) h.onConfirm(res.value);
        wx.hideKeyboard({});
      });
      wx.onKeyboardComplete(function (res) {
        var h = keyboardHandlers;
        keyboardHandlers = null;
        if (h && h.onComplete) h.onComplete(res.value);
      });
    }

    var platform = {
      kind: 'wx',
      canvas: canvas,
      ctx: ctx,
      width: screenW,
      height: screenH,
      pixelRatio: info.pixelRatio || 1,
      safeTop: safeTop,
      safeBottom: safeBottom,
      params: {},

      requestFrame: function (cb) {
        if (typeof root.requestAnimationFrame === 'function') root.requestAnimationFrame(cb);
        else setTimeout(function () { cb(Date.now()); }, 16);
      },

      onTouch: function (cb) {
        var pick = function (e) {
          var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
          return t ? { x: t.clientX, y: t.clientY } : null;
        };
        wx.onTouchStart(function (e) {
          var p = pick(e);
          if (p) cb({ type: 'start', x: p.x, y: p.y, t: Date.now() });
        });
        wx.onTouchMove(function (e) {
          var p = pick(e);
          if (p) cb({ type: 'move', x: p.x, y: p.y, t: Date.now() });
        });
        var end = function (e) {
          var p = pick(e);
          if (p) cb({ type: 'end', x: p.x, y: p.y, t: Date.now() });
        };
        wx.onTouchEnd(end);
        wx.onTouchCancel(end);
      },

      onShow: function (cb) { wx.onShow(cb); },
      onHide: function (cb) { wx.onHide(cb); },

      request: function (opts) {
        return new Promise(function (resolve, reject) {
          wx.request({
            url: opts.url,
            method: opts.method || 'GET',
            header: opts.headers || {},
            data: opts.data,
            timeout: opts.timeout || 10000,
            success: function (res) { resolve({ status: res.statusCode, data: res.data }); },
            fail: function (err) { reject(err); },
          });
        });
      },

      storage: {
        get: function (k) {
          try { return wx.getStorageSync(k) || ''; } catch (e) { return ''; }
        },
        set: function (k, v) {
          try { wx.setStorageSync(k, v); } catch (e) { /* 存储满时忽略 */ }
        },
        remove: function (k) {
          try { wx.removeStorageSync(k); } catch (e) { /* ignore */ }
        },
      },

      showKeyboard: function (opts) {
        if (typeof wx.showKeyboard !== 'function') return;
        bindKeyboard();
        keyboardHandlers = opts;
        wx.showKeyboard({
          defaultValue: opts.defaultValue || '',
          maxLength: opts.maxLength || 140,
          multiple: false,
          confirmHold: true,
          confirmType: 'done',
          fail: function () { keyboardHandlers = null; },
        });
      },

      hideKeyboard: function () {
        if (typeof wx.hideKeyboard === 'function') wx.hideKeyboard({});
      },

      // 微信会话：拿 code 供后端换取 openid（当前仓库后端还没有 wx 登录端点，
      // 这里只把 code 备好，登录仍走 /api/login，避免单方面改接口契约）
      wxLogin: function () {
        return new Promise(function (resolve, reject) {
          if (typeof wx.login !== 'function') return reject(new Error('wx.login 不可用'));
          wx.login({
            success: function (res) { resolve(res.code || ''); },
            fail: function (err) { reject(err); },
          });
        });
      },

      vibrate: function () {
        if (typeof wx.vibrateShort === 'function') {
          try { wx.vibrateShort({ type: 'light' }); } catch (e) { /* ignore */ }
        }
      },
    };

    return platform;
  }

  GT.platform.createWxPlatform = createWxPlatform;
})(typeof globalThis !== 'undefined' ? globalThis : this);
