// ====== 主题令牌：颜色 / 字体 / 尺寸 ======
// 所有绘制尺寸都以 390 逻辑宽为基准（设计稿宽度），运行时按屏幕宽度等比缩放。
// 美术资源策略：本内核不加载任何位图 / 字体文件，全部用 Canvas 矢量绘制 +
//   系统字体，因此不存在第三方素材授权问题；后续要换衬线字体需自带
//   OFL/CC0 授权的 ttf（如 Noto Serif CJK），再走 wx.loadFont。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  var colors = {
    bg0: '#0b0d12',
    bg1: '#11141b',
    bg2: '#151922',
    panel: '#171b24',
    panelAlt: '#1d222d',
    line: '#2a3140',
    lineSoft: '#222836',
    text: '#e7e2d6',
    sub: '#9aa4b4',
    faint: '#6b7382',
    gold: '#c9a86a',
    goldBright: '#e8cf9a',
    goldDim: '#8d7448',
    danger: '#c4574d',
    green: '#74b183',
    blue: '#7d9cc0',
    purple: '#9a86b8',
    overlay: 'rgba(6, 8, 12, 0.72)',
  };

  var fonts = {
    // 微信小游戏只保证系统字体可用，因此衬线族给出多级回退
    serif: '"Noto Serif CJK SC", "Songti SC", "STSong", serif',
    sans: '"Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  };

  var size = {
    micro: 9,
    tiny: 10,
    small: 11,
    base: 12,
    body: 13,
    title: 15,
    heading: 17,
    display: 27,
  };

  var space = { xs: 4, sm: 6, md: 10, lg: 14, xl: 18, xxl: 24 };

  function font(px, weight, family) {
    return (weight ? weight + ' ' : '') + px + 'px ' + (family || fonts.sans);
  }

  GT.theme = {
    designWidth: 390,
    colors: colors,
    fonts: fonts,
    size: size,
    space: space,
    radius: 4,
    // 底部 Tab 高度 + 顶部 Header 高度（不含安全区）
    tabBarHeight: 52,
    headerHeight: 46,
    font: font,
    serif: function (px, weight) { return font(px, weight || '400', fonts.serif); },
    sans: function (px, weight) { return font(px, weight || '400', fonts.sans); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
