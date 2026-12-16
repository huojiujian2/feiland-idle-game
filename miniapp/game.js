// ====== 灰塔手札 · 小游戏入口（微信 Canvas 版） ======
// 说明：本文件只做三件事——按依赖顺序加载内核、创建平台适配器、启动 UI。
//   所有业务代码都在 js/ 下，浏览器验证壳（web/）复用同一份 js/，因此内核不能直接
//   依赖 wx.* 全局对象，只能通过 platform 适配器访问宿主能力。
require('./js/core/theme.js');
require('./js/core/text.js');
require('./js/core/format.js');
require('./js/core/layout.js');
require('./js/core/hit.js');
require('./js/core/list.js');
require('./js/core/modal.js');
require('./js/core/input.js');
require('./js/core/widgets.js');
require('./js/net/api.js');
require('./js/core/app.js');
require('./js/pages/login.js');
require('./js/pages/character.js');
require('./js/pages/map.js');
require('./js/main.js');
require('./js/platform/wx-adapter.js');

var platform = GT.platform.createWxPlatform();
GT.main.boot(platform);
