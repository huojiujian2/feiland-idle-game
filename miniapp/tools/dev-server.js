// ====== 本地验证壳静态服务器（仅开发用，不进小游戏包） ======
// 作用：把 miniapp/ 以静态站点方式提供，并把 /api 反代到后端 3001，
//   这样浏览器里是「同源请求」，不触发后端 CORS 白名单，也不用改 3000/3001 的端口约定。
// 用法：node miniapp/tools/dev-server.js  → http://localhost:3100/web/index.html
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3100);
const API_HOST = process.env.API_HOST || '127.0.0.1';
const API_PORT = Number(process.env.API_PORT || 3001);
const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    // 内核文件改完立刻生效，避免浏览器缓存导致"改了没反应"
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname.startsWith('/api/')) {
    // 去掉 Origin/Referer：验证壳是「同源反代」，带上浏览器 Origin 会触发后端 CORS 白名单拒绝
    const headers = Object.assign({}, req.headers, { host: API_HOST + ':' + API_PORT });
    delete headers.origin;
    delete headers.referer;
    const proxy = http.request({
      host: API_HOST,
      port: API_PORT,
      path: req.url,
      method: req.method,
      headers: headers,
    }, (upstream) => {
      res.writeHead(upstream.statusCode, upstream.headers);
      upstream.pipe(res);
    });
    proxy.on('error', (err) => send(res, 502, '后端未启动: ' + err.message));
    req.pipe(proxy);
    return;
  }

  let filePath = url.pathname === '/' ? '/web/index.html' : url.pathname;
  filePath = path.join(ROOT, path.normalize(filePath).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(ROOT)) return send(res, 403, 'forbidden');

  fs.readFile(filePath, (err, buf) => {
    if (err) return send(res, 404, 'not found: ' + url.pathname);
    send(res, 200, buf, MIME[path.extname(filePath)] || 'application/octet-stream');
  });
});

server.listen(PORT, () => {
  console.log(`[miniapp] 验证壳: http://localhost:${PORT}/web/index.html`);
  console.log(`[miniapp] API 反代: /api → http://${API_HOST}:${API_PORT}`);
});
