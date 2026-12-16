// ====== 界面截图脚本（开发/备案素材用） ======
// 用无头 Chrome + CDP 驱动 miniapp/web 验证壳，按 390×844@2x 输出真实渲染截图。
// 前置：后端 3001 已启动、验证壳 3100 已启动、演示账号已存在。
//   node miniapp/tools/dev-server.js
//   node miniapp/tools/screenshot.js --user graytower --pass grey123456
// 需要 Node ≥ 22（用内置 WebSocket 连 CDP；小游戏本体只要求基础库，不依赖 Node 版本）。
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  args[k] = process.argv[i + 1];
}

const BASE = args.base || 'http://127.0.0.1:3100';
const OUT = path.resolve(args.out || path.join(__dirname, '..', 'screenshots'));
const USER = args.user || 'graytower';
const PASS = args.pass || 'grey123456';
const CHROME = args.chrome || process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const W = 390;
const H = 844;
const DPR = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-shot-'));
const port = 9400 + Math.floor(Math.random() * 200);
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--mute-audio', '--no-first-run', '--disable-extensions',
  '--remote-debugging-port=' + port,
  '--user-data-dir=' + profile,
  'about:blank',
], { stdio: 'ignore' });

function connect() {
  let id = 0;
  const pending = new Map();
  const events = { errors: [], logs: [] };
  let ws;
  return (async () => {
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      await sleep(200);
      try {
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        target = list.find((t) => t.type === 'page') || null;
      } catch (e) { /* 等 Chrome 起来 */ }
    }
    if (!target) throw new Error('无法连接 Chrome CDP');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        events.errors.push((d.exception && d.exception.description) || d.text);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        events.logs.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    return { send, events, close: () => ws.close() };
  })();
}

async function evaluate(send, expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const cdp = await connect();
  const { send } = cdp;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: W, height: H, deviceScaleFactor: DPR, mobile: true,
  });

  async function shot(name, query, readyExpr, extraWait) {
    const url = BASE + '/web/index.html' + query;
    await send('Page.navigate', { url });
    const start = Date.now();
    let ok = false;
    while (Date.now() - start < 15000) {
      await sleep(250);
      ok = await evaluate(send, '!!(window.__GT__ && window.__GT__.game && (function (g) { return (' +
        readyExpr + '); })(window.__GT__.game))');
      if (ok) break;
    }
    await sleep(extraWait == null ? 500 : extraWait);
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = path.join(OUT, name + '.png');
    fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    console.log((ok ? '[ok]   ' : '[warn] ') + name + ' → ' + file);
    return ok;
  }

  const login = 'g.pageId === "login"';
  const charPage = 'g.pageId === "character" && !!g.player';
  const mapPage = 'g.pageId === "map" && !!g.player';

  await shot('01-login', '?nologin=1&page=login', login, 700);

  // 离线收益：登录前静置（服务端 lastActiveAt 超过 30s 阈值即返回 offlineSummary）。
  //   放在角色页之前，避免前面的登录把 lastActiveAt 刷新掉。
  if (args['skip-offline'] !== '1') {
    const wait = Number(args['offline-wait'] || 45);
    if (wait > 0) {
      console.log('[..]   等待 ' + wait + 's 以产生真实离线收益…');
      await sleep(wait * 1000);
    }
    await shot('02-offline-summary',
      '?user=' + encodeURIComponent(USER) + '&pass=' + encodeURIComponent(PASS) + '&page=character',
      'g.pageId === "character" && g.modal.stack.some(function (m) { return m.id === "offline-summary"; })',
      900);
  }

  await shot('03-character', '?user=' + encodeURIComponent(USER) + '&pass=' + encodeURIComponent(PASS) + '&page=character&nooffline=1', charPage, 900);

  await shot('04-map', '?user=' + encodeURIComponent(USER) + '&pass=' + encodeURIComponent(PASS) + '&page=map', mapPage, 1200);

  if (cdp.events.errors.length) {
    console.log('\n页面异常:');
    cdp.events.errors.forEach((e) => console.log(' - ' + e));
  }
  cdp.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  process.exit(cdp.events.errors.length ? 1 : 0);
})().catch((e) => {
  console.error('截图失败:', e && e.stack || e);
  chrome.kill();
  process.exit(1);
});
