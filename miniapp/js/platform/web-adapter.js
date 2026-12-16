// ====== 浏览器验证壳平台适配器（开发用） ======
// 目的：不依赖微信开发者工具就能在浏览器里跑同一份内核，方便截图 / 自查布局。
// 它不属于小游戏包（miniapp/web 只在本地验证时加载）。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  GT.platform = GT.platform || {};

  function createWebPlatform(canvas) {
    var ctx = canvas.getContext('2d');
    var dpr = root.devicePixelRatio || 1;
    var params = {};
    try {
      var sp = new URLSearchParams(root.location.search);
      sp.forEach(function (v, k) { params[k] = v; });
    } catch (e) { /* 老浏览器忽略 */ }

    var input = null;
    var activeKeyboard = null;

    function ensureInput() {
      if (input) return input;
      input = document.createElement('input');
      input.id = 'gt-keyboard';
      input.autocomplete = 'off';
      input.setAttribute('autocapitalize', 'off');
      input.style.position = 'fixed';
      input.style.left = '50%';
      input.style.top = '50%';
      input.style.width = '1px';
      input.style.height = '1px';
      input.style.opacity = '0';
      input.style.border = '0';
      input.style.background = 'transparent';
      input.style.zIndex = '9';
      document.body.appendChild(input);
      input.addEventListener('input', function () {
        if (activeKeyboard && activeKeyboard.onInput) activeKeyboard.onInput(input.value);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && activeKeyboard) {
          var h = activeKeyboard;
          activeKeyboard = null;
          if (h.onConfirm) h.onConfirm(input.value);
          input.blur();
        }
      });
      input.addEventListener('blur', function () {
        if (!activeKeyboard) return;
        var h = activeKeyboard;
        activeKeyboard = null;
        if (h.onComplete) h.onComplete(input.value);
      });
      return input;
    }

    function resize() {
      var w = root.innerWidth;
      var h = root.innerHeight;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      platform.width = w;
      platform.height = h;
    }

    var platform = {
      kind: 'web',
      canvas: canvas,
      ctx: ctx,
      width: root.innerWidth,
      height: root.innerHeight,
      pixelRatio: dpr,
      safeTop: 0,
      safeBottom: 0,
      params: params,

      requestFrame: function (cb) { root.requestAnimationFrame(cb); },

      onTouch: function (cb) {
        var down = false;
        var toLocal = function (e) {
          var r = canvas.getBoundingClientRect();
          return { x: e.clientX - r.left, y: e.clientY - r.top };
        };
        canvas.addEventListener('pointerdown', function (e) {
          down = true;
          var p = toLocal(e);
          cb({ type: 'start', x: p.x, y: p.y, t: performance.now() });
          if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
        });
        canvas.addEventListener('pointermove', function (e) {
          if (!down) return;
          var p = toLocal(e);
          cb({ type: 'move', x: p.x, y: p.y, t: performance.now() });
        });
        var up = function (e) {
          if (!down) return;
          down = false;
          var p = toLocal(e);
          cb({ type: 'end', x: p.x, y: p.y, t: performance.now() });
        };
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', up);
      },

      onShow: function (cb) {
        document.addEventListener('visibilitychange', function () {
          if (!document.hidden) cb();
        });
      },
      onHide: function (cb) {
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) cb();
        });
      },

      request: function (opts) {
        return fetch(opts.url, {
          method: opts.method || 'GET',
          headers: opts.headers || {},
          body: opts.data == null ? undefined : JSON.stringify(opts.data),
        }).then(function (res) {
          return res.text().then(function (txt) {
            var data = null;
            try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
            return { status: res.status, data: data };
          });
        });
      },

      storage: {
        get: function (k) {
          try { return root.localStorage.getItem(k) || ''; } catch (e) { return ''; }
        },
        set: function (k, v) {
          try { root.localStorage.setItem(k, v); } catch (e) { /* ignore */ }
        },
        remove: function (k) {
          try { root.localStorage.removeItem(k); } catch (e) { /* ignore */ }
        },
      },

      showKeyboard: function (opts) {
        var el = ensureInput();
        el.value = opts.defaultValue || '';
        activeKeyboard = opts;
        el.focus();
        // 桌面浏览器里光标已在输入框，直接选中末尾，方便连打
        try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* ignore */ }
      },

      hideKeyboard: function () {
        if (!input) return;
        activeKeyboard = null;
        input.blur();
      },

      wxLogin: function () { return Promise.reject(new Error('非微信环境')); },
      vibrate: function () {},

      resize: resize,
    };

    resize();
    root.addEventListener('resize', function () {
      resize();
      if (platform.onResize) platform.onResize();
    });

    return platform;
  }

  GT.platform.createWebPlatform = createWebPlatform;
})(typeof globalThis !== 'undefined' ? globalThis : this);
