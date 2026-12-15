#!/usr/bin/env node
// API 契约 diff：client/src/api.js（Web 端） vs miniapp/src/shared/api.js（小游戏端）
// 对比内容：
//   1. 默认导出的方法名集合（缺失 / 多余）
//   2. 每个方法首个 request() 调用的 URL 模板（逐字比较，仅折叠空白）
//   3. HTTP 方法（GET/POST/DELETE ...）
// 发现任何漂移即以非 0 退出码结束，可直接在 CI 中运行：
//   node miniapp/scripts/contract-diff.mjs
// 说明：纯静态解析，不执行两份源码，不依赖 node_modules。

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const WEB_API = path.resolve(here, '../../client/src/api.js')
const MINI_API = path.resolve(here, '../src/shared/api.js')

// ---------- 词法辅助 ----------

function skipString(src, i) {
  const quote = src[i]
  i += 1
  while (i < src.length) {
    const c = src[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (quote === '`' && c === '$' && src[i + 1] === '{') {
      const close = findMatching(src, i + 1)
      if (close === -1) return src.length
      i = close + 1
      continue
    }
    if (c === quote) return i + 1
    i += 1
  }
  return i
}

function skipTrivia(src, i) {
  while (i < src.length) {
    const c = src[i]
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i += 1
      continue
    }
    if (c === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i)
      i = nl === -1 ? src.length : nl + 1
      continue
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      i = end === -1 ? src.length : end + 2
      continue
    }
    break
  }
  return i
}

const CLOSERS = { '(': ')', '{': '}', '[': ']' }

function findMatching(src, openIndex) {
  const stack = [CLOSERS[src[openIndex]]]
  if (!stack[0]) return -1
  let i = openIndex + 1
  while (i < src.length) {
    const c = src[i]
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(src, i)
      continue
    }
    if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) {
      i = skipTrivia(src, i)
      continue
    }
    if (CLOSERS[c]) {
      stack.push(CLOSERS[c])
      i += 1
      continue
    }
    if (c === ')' || c === '}' || c === ']') {
      if (stack[stack.length - 1] === c) {
        stack.pop()
        if (!stack.length) return i
      }
      i += 1
      continue
    }
    i += 1
  }
  return -1
}

function splitTopLevel(text) {
  const args = []
  let depth = 0
  let start = 0
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(text, i)
      continue
    }
    if (c === '(' || c === '{' || c === '[') {
      depth += 1
      i += 1
      continue
    }
    if (c === ')' || c === '}' || c === ']') {
      depth = Math.max(0, depth - 1)
      i += 1
      continue
    }
    if (c === ',' && depth === 0) {
      args.push(text.slice(start, i))
      start = i + 1
    }
    i += 1
  }
  args.push(text.slice(start))
  return args
}

// ---------- 解析 ----------

function findRequestCall(snippet) {
  let i = 0
  while (i < snippet.length) {
    const c = snippet[i]
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(snippet, i)
      continue
    }
    if (c === '/' && (snippet[i + 1] === '/' || snippet[i + 1] === '*')) {
      i = skipTrivia(snippet, i)
      continue
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i
      while (j < snippet.length && /[A-Za-z0-9_$]/.test(snippet[j])) j += 1
      const word = snippet.slice(i, j)
      const k = skipTrivia(snippet, j)
      if (word === 'request' && snippet[k] === '(') {
        const close = findMatching(snippet, k)
        if (close === -1) return null
        return { argsText: snippet.slice(k + 1, close) }
      }
      i = j
      continue
    }
    i += 1
  }
  return null
}

function normalizeUrl(expr) {
  let text = String(expr || '').trim()
  if (!text) return null
  const first = text[0]
  const last = text[text.length - 1]
  if ((first === '`' && last === '`') || ((first === "'" || first === '"') && last === first)) {
    text = text.slice(1, -1)
  }
  return text.replace(/\s+/g, ' ').trim()
}

function analyzeMethod(snippet) {
  const call = findRequestCall(snippet)
  if (!call) return { url: null, httpMethod: null }
  const args = splitTopLevel(call.argsText)
  const url = normalizeUrl(args[0])
  const methodMatch = /method\s*:\s*['"]([A-Za-z]+)['"]/.exec(call.argsText)
  return { url, httpMethod: methodMatch ? methodMatch[1].toUpperCase() : 'GET' }
}

function parseMethods(body) {
  const methods = new Map()
  let i = 0
  while (i < body.length) {
    i = skipTrivia(body, i)
    if (i >= body.length) break
    if (body[i] === ',') {
      i += 1
      continue
    }
    // 对象字面量方法：async? name(params) { ... }
    const match = /^(async\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(body.slice(i))
    if (!match) {
      const next = body.indexOf(',', i)
      i = next === -1 ? body.length : next + 1
      continue
    }
    const name = match[2]
    const parenOpen = i + match[0].length - 1
    const parenClose = findMatching(body, parenOpen)
    if (parenClose === -1) throw new Error(`方法 ${name} 的参数括号未闭合`)
    const braceOpen = skipTrivia(body, parenClose + 1)
    if (body[braceOpen] !== '{') {
      i = parenClose + 1
      continue
    }
    const braceClose = findMatching(body, braceOpen)
    if (braceClose === -1) throw new Error(`方法 ${name} 的函数体未闭合`)
    if (methods.has(name)) throw new Error(`默认导出存在重复方法：${name}`)
    methods.set(name, analyzeMethod(body.slice(braceOpen + 1, braceClose)))
    i = braceClose + 1
  }
  return methods
}

function parseApiFile(file) {
  const src = fs.readFileSync(file, 'utf8')
  const marker = 'export default {'
  const at = src.indexOf(marker)
  if (at === -1) throw new Error(`${file} 中未找到 "${marker}"`)
  const braceOpen = at + marker.length - 1
  const braceClose = findMatching(src, braceOpen)
  if (braceClose === -1) throw new Error(`${file} 默认导出对象未闭合`)
  return parseMethods(src.slice(braceOpen + 1, braceClose))
}

// ---------- 对比 ----------

let problems = 0

function report(message) {
  problems += 1
  console.error(message)
}

try {
  const web = parseApiFile(WEB_API)
  const mini = parseApiFile(MINI_API)

  console.log(`契约源：${path.relative(process.cwd(), WEB_API)}（${web.size} 个方法）`)
  console.log(`契约端：${path.relative(process.cwd(), MINI_API)}（${mini.size} 个方法）`)

  for (const [name, spec] of web) {
    if (!spec.url) report(`✗ 解析失败：Web 端 ${name} 未找到 request() URL`)
  }
  for (const [name, spec] of mini) {
    if (!spec.url) report(`✗ 解析失败：小游戏端 ${name} 未找到 request() URL`)
  }

  for (const name of web.keys()) {
    if (!mini.has(name)) report(`✗ 小游戏端缺失方法：${name}`)
  }
  for (const name of mini.keys()) {
    if (!web.has(name)) report(`✗ 小游戏端多出方法：${name}`)
  }

  for (const [name, a] of web) {
    if (!mini.has(name)) continue
    const b = mini.get(name)
    if (a.url !== b.url) {
      report(`✗ URL 模板漂移：${name}\n    Web 端 : ${a.url}\n    小游戏 : ${b.url}`)
    }
    if (a.httpMethod !== b.httpMethod) {
      report(`✗ HTTP 方法漂移：${name}（Web ${a.httpMethod} / 小游戏 ${b.httpMethod}）`)
    }
  }

  if (web.size === 0 || mini.size === 0) {
    report('✗ 解析结果为空，脚本可能失效，拒绝通过')
  }

  if (problems > 0) {
    console.error(`\n契约检查失败：共 ${problems} 处漂移。`)
    process.exit(1)
  }
  console.log(`\n✓ 契约一致：方法名、URL 模板、HTTP 方法均未漂移。`)
} catch (e) {
  console.error(`契约检查异常：${e && e.message}`)
  process.exit(1)
}
