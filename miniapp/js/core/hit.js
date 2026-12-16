// ====== 命中测试：绘制顺序即层级顺序，后加入者优先命中 ======
// 页面每帧重建区域（begin → add → 绘制），移动端触摸只做一次逆序扫描，
// 复杂度 O(区域数)，实测单屏 60~120 个区域无压力。
(function (root) {
  'use strict';
  var GT = root.GT || (root.GT = {});

  function create() {
    return {
      regions: [],
      begin: function () { this.regions.length = 0; },
      add: function (region) {
        this.regions.push(region);
        return region;
      },
      find: function (x, y) {
        for (var i = this.regions.length - 1; i >= 0; i--) {
          var r = this.regions[i];
          if (r.disabled) continue;
          if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
        }
        return null;
      },
      // 调试用：打印当前帧区域，"按钮点不到"时很好用
      dump: function () {
        return this.regions.map(function (r) {
          return r.id + ':' + Math.round(r.x) + ',' + Math.round(r.y) + ',' + Math.round(r.w) + 'x' + Math.round(r.h);
        });
      },
    };
  }

  GT.hit = { create: create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
