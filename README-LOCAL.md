# 灰塔手札 · 本地运行指南（交给本地 AI / 开发者）

> 仓库来自 feiland-idle-game：前端 Vue 3 + Vite（3000），后端 Express（3001），独立后台 admin（4000），微信小游戏工程在 `miniapp/`。
> 运行时只要求 Node ≥ 18；仓库虽声明 pnpm，但只提交了 `package-lock.json`，统一用 npm。

## 1. 安装依赖

```bash
npm install
```

后台管理端依赖独立安装：

```bash
cd admin && npm install && cd ..
```

## 2. 启动（开发 / 生产）

```bash
# 开发模式：同时起后端 3001 + Vite 前端 3000
npm run dev

# 或分开起
npm run dev:server   # node server/index.js  → 3001
npm run dev:client   # vite                  → 3000（/api 自动代理到 3001）
```

```bash
# 生产模式：先构建前端，再同时起 3000 静态服务 + 3001 API
npm run build        # 只构建 client，输出 client/dist
npm start            # node server/start-all.js：3000 页面 + 3001 API
```

注意：根目录 `npm run build` **只构建 client**；admin 必须单独构建：

```bash
cd admin && npm run build   # 产物输出到 server/public/admin
```

数据库默认是文件型存档 `server/db.json`（已在 .gitignore 中，首次启动自动生成）；如需隔离存档可用 `DB_PATH=/tmp/db.json`。

## 3. 小游戏（miniapp/）

```bash
# 微信开发者工具 → 小游戏 → 导入项目 → 目录选 miniapp/
# AppID 用 wx5440a9465a883709（已写在 miniapp/project.config.json 的 "appid" 字段）
```

- 后端地址：`http://127.0.0.1:3001`（固定端口，不要改）。
- 本地联调必须打开：开发者工具「详情 → 本地设置 → 勾选『不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书』」，否则 `wx.request` 无法访问 localhost。
- 调试基础库建议选 3.18.2 或更高。
- 不装开发者工具时的浏览器验证壳（复用同一份 `js/`）：

```bash
node miniapp/tools/dev-server.js
# 打开 http://localhost:3100/web/index.html?user=graytower&pass=grey123456&page=character
```

- 批量出图（390×844@2x，写入 `miniapp/screenshots/`）：

```bash
node miniapp/tools/screenshot.js --user graytower --pass grey123456
```

> `miniapp/test/`、`miniapp/tools/`、`miniapp/web/` 是开发辅助，不属于小游戏包；交付给开发者工具只需要 `game.js`、`game.json`、`project.config.json`、`js/`。

## 4. 测试

```bash
npm test                             # 后端 server 用例（node --test）
node --test miniapp/test/*.test.js   # 小游戏 UI 内核用例（断行/布局/虚拟列表）
```

## 5. 未合并分支（改动尚未进入 main）

| 分支 | commit SHA | 内容 |
| --- | --- | --- |
| `trae/server-compliance-fixes` | `115454e` | 服务端合规修复（火箭下线、结算与倍率修复、斗鸡赛制） |
| `trae/client-compliance-fixes` | `1bc2491` | Web 前端合规与体积优化（去火箭入口、图标内联、密码不落盘） |
| `trae/minigame-playable` | `165c140` | 微信小游戏 `miniapp/`（UI 内核 + 三页 + 工具 + 截图） |

查看与合入：

```bash
git branch -a
git log --oneline -1 trae/minigame-playable
git show --stat 165c140
git merge --no-ff trae/minigame-playable   # 确认无误后再合
```

若某个分支在本地不存在（例如只拿到 patch），用 `git am <patch>` 或 `git apply <patch>` 导入后再合并；`trae/client-compliance-fixes` 对应的补丁文件可从团队共享盘获取。

## 6. 已知坑

- 端口固定：前端 3000、后端 3001，`vite.config.js` 开了 `strictPort`，3000 被占用会直接报错而不是换端口。
- Docker 构建需要 `server/public/admin`，必须先单独构建 admin，否则镜像构建失败。
- 小游戏 `game.json` 不要写空字符串字段（如 `"workers": ""`），开发者工具会直接报配置错误。
- `client/` 是 Web 版原样保留，改动小游戏不要动 `client/src`；两边共用后端接口。
