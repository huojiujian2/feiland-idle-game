// ====== 启动装配：注册页面 + 恢复会话 ======
// 会话恢复：本地有 token/username 时，先 /api/player/:u 拉一次完整视图（会带回
//   offlineSummary），恢复失败（401）则由 api 触发回到登录页。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function boot(platform) {
    var game = new GT.app.Game(platform);
    game.registerPage('login', GT.pages.login);
    game.registerPage('character', GT.pages.character);
    game.registerPage('map', GT.pages.map);
    game.start('login');

    var params = platform.params || {};
    var token = GT.api.getToken();
    var user = GT.api.getUsername();
    var target = params.page || 'character';

    function enter(r) {
      if (!r || !r.success) return false;
      if (!r.hasCharacter || !r.data) {
        GT.pages.login.view = 'create';
        return false;
      }
      game.setPlayer(r.data);
      game.go(target === 'map' ? 'map' : 'character');
      if (r.offlineSummary && params.nooffline !== '1') game.showOffline(r.offlineSummary);
      return true;
    }

    if (params.nologin === '1') return game;

    // 验证壳专用：?user=xxx&pass=yyy 直接登录（只在 web 适配器里存在 params）
    if (platform.kind === 'web' && params.user && params.pass) {
      GT.api.login(params.user, params.pass).then(enter);
      return game;
    }

    if (token && user) {
      GT.api.getPlayer(user).then(function (r) {
        if (r && r.success && r.data && r.data.player) {
          game.setPlayer(r.data.player);
          game.go(target === 'map' ? 'map' : 'character');
          if (r.data.offlineSummary) game.showOffline(r.data.offlineSummary);
        }
      });
    }
    return game;
  }

  GT.main = { boot: boot };
})(typeof globalThis !== 'undefined' ? globalThis : this);
