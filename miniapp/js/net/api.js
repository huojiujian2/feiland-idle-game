// ====== 后端接口封装（与 server/routes 一一对应） ======
// 只在登录 / 切区 / 加点等写操作走这里；轮询统一走 view-light（后端已做视图缓存）。
// 约定：绝不在这里做任何"结算"——离线收益、经验、金币全部以服务端返回为准。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});
  var TOKEN_KEY = 'gt_token';
  var USER_KEY = 'gt_user';

  var state = {
    platform: null,
    baseUrl: '',
    token: '',
    username: '',
    onUnauthorized: null,
  };

  function init(platform, opts) {
    opts = opts || {};
    state.platform = platform;
    state.baseUrl = opts.baseUrl || '';
    state.token = platform.storage.get(TOKEN_KEY) || '';
    state.username = platform.storage.get(USER_KEY) || '';
  }

  function setAuth(token, username) {
    state.token = token || '';
    state.username = username || '';
    if (token) state.platform.storage.set(TOKEN_KEY, token);
    else state.platform.storage.remove(TOKEN_KEY);
    if (username) state.platform.storage.set(USER_KEY, username);
    else state.platform.storage.remove(USER_KEY);
  }

  function request(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    return state.platform.request({
      url: state.baseUrl + path,
      method: opts.method || 'GET',
      headers: headers,
      data: opts.body,
      timeout: opts.timeout || 10000,
    }).then(function (res) {
      var data = res.data;
      if (res.status === 401) {
        setAuth('', '');
        if (state.onUnauthorized) state.onUnauthorized();
        return { success: false, status: 401, message: (data && data.message) || '登录已过期' };
      }
      if (!data || typeof data.success === 'undefined') {
        return { success: false, status: res.status, message: '服务器响应格式异常' };
      }
      if (!data.success && !data.message) data.message = '请求失败 (' + res.status + ')';
      if (!data.success) data.status = res.status;
      return data;
    }).catch(function (err) {
      return {
        success: false,
        status: 0,
        message: '网络异常：' + ((err && (err.errMsg || err.message)) || '无法连接服务器'),
      };
    });
  }

  function login(username, password) {
    return request('/api/login', { method: 'POST', body: { username: username, password: password } })
      .then(function (r) {
        if (r.success && r.token) setAuth(r.token, r.username || username);
        return r;
      });
  }

  function register(username, password) {
    return request('/api/register', { method: 'POST', body: { username: username, password: password } });
  }

  function createCharacter(username, charName) {
    return request('/api/player/' + encodeURIComponent(username) + '/create-character', {
      method: 'POST', body: { charName: charName },
    });
  }

  function getPlayer(username) {
    return request('/api/player/' + encodeURIComponent(username));
  }

  function getViewLight(username) {
    return request('/api/player/' + encodeURIComponent(username) + '/view-light');
  }

  function getViewMap(username) {
    return request('/api/player/' + encodeURIComponent(username) + '/view-map');
  }

  function getAreas() {
    return request('/api/areas');
  }

  function setArea(username, areaId) {
    return request('/api/player/' + encodeURIComponent(username) + '/area', {
      method: 'POST', body: { areaId: areaId },
    });
  }

  function allocate(username, delta) {
    return request('/api/player/' + encodeURIComponent(username) + '/attributes', {
      method: 'POST', body: delta,
    });
  }

  GT.api = {
    init: init,
    request: request,
    login: login,
    register: register,
    createCharacter: createCharacter,
    getPlayer: getPlayer,
    getViewLight: getViewLight,
    getViewMap: getViewMap,
    getAreas: getAreas,
    setArea: setArea,
    allocate: allocate,
    setAuth: setAuth,
    getUsername: function () { return state.username; },
    getToken: function () { return state.token; },
    setUnauthorizedHandler: function (fn) { state.onUnauthorized = fn; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
