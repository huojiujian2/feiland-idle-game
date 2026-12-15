#!/usr/bin/env node
// 构建：src/main.js（ESM）→ game.js（CommonJS 单文件）
// 小游戏运行时只保证 CommonJS，且 @vue/reactivity 的包入口带 process.env，
// 因此用 esbuild 统一打包并注入 NODE_ENV=production。
// 用法：node scripts/build.mjs（在 miniapp/ 下执行 npm run build）

import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outfile = path.join(root, 'game.js')

await build({
  absWorkingDir: root,
  entryPoints: ['src/main.js'],
  outfile,
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2017'],
  minify: true,
  legalComments: 'inline',
  charset: 'utf8',
  define: {
    'process.env.NODE_ENV': '"production"'
  },
  banner: {
    js: '// 自动生成文件：源码在 miniapp/src/，修改后请执行 npm run build（勿直接编辑）。'
  },
  logLevel: 'warning'
})

const bytes = fs.statSync(outfile).size
console.log(`[build] game.js 已生成：${(bytes / 1024).toFixed(1)} KB`)
