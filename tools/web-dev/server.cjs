'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const port = 18765;
const origin = 'http://127.0.0.1:' + port;
const root = path.resolve(__dirname, '../../app/src/main/assets/web');
const clients = new Set();
const changed = new Set();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
};
let revision = Date.now();
let changeTimer;
const fingerprints = new Map();

function fingerprint(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function indexFiles(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) indexFiles(file);
    else if (entry.isFile()) fingerprints.set(path.relative(root, file).split(path.sep).join('/'), fingerprint(file));
  }
}
indexFiles(root);

function event(response, name, value) {
  response.write('event: ' + name + '\ndata: ' + JSON.stringify(value) + '\n\n');
}

async function request(request, response) {
  if (request.headers.host !== '127.0.0.1:' + port ||
      request.headers.origin && request.headers.origin !== origin) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }
  const url = new URL(request.url, origin);
  if (url.origin !== origin) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  if (url.pathname === '/web/__dev/events' && request.method === 'GET') {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive'
    });
    response.flushHeaders();
    clients.add(response);
    event(response, 'ready', { revision });
    response.on('close', () => clients.delete(response));
    return;
  }

  let file;
  if (url.pathname === '/web/__dev/client.js') {
    file = path.join(__dirname, 'hot-reload.js');
  } else {
    if (!url.pathname.startsWith('/web/')) {
      response.writeHead(404).end('Not found');
      return;
    }
    const relative = decodeURIComponent(url.pathname.slice('/web/'.length));
    file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
  }

  const extension = path.extname(file).toLowerCase();
  let body = await fsp.readFile(file);
  if (url.pathname === '/web/index.html') {
    // The native image origin remains private to the app; only debug permits the local change feed.
    const html = body.toString('utf8')
      .replace("img-src 'self'", "img-src 'self' https://appassets.androidplatform.net")
      .replace("connect-src 'none'", "connect-src 'self'")
      .replace('</head>', '<script id="ledger-dev-client" data-revision="' + revision +
        '" src="/web/__dev/client.js"></script>\n </head>');
    body = Buffer.from(html);
  }
  response.writeHead(200, {
    'Content-Type': types[extension] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}

const server = http.createServer((req, res) => {
  request(req, res).catch(error => {
    console.error('[resource] ' + req.url + ': ' + error.message);
    if (!res.headersSent) res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('页面资源加载失败');
  });
});

const watcher = fs.watch(root, { recursive: true }, (_, filename) => {
  if (!filename || !/\.(html|css|js|png|jpe?g|webp|svg|woff2?)$/i.test(filename)) return;
  changed.add(String(filename).split(path.sep).join('/'));
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => {
    // Windows also reports metadata/access changes; notify only when source bytes actually change.
    const files = [...changed].filter(relative => {
      const file = path.join(root, relative);
      if (!fs.existsSync(file)) return fingerprints.delete(relative);
      const next = fingerprint(file);
      if (fingerprints.get(relative) === next) return false;
      fingerprints.set(relative, next);
      return true;
    });
    changed.clear();
    if (!files.length) return;
    revision++;
    for (const response of clients) event(response, 'change', { revision, files });
    console.log('[update] ' + files.join(', '));
  }, 140);
});
const heartbeat = setInterval(() => {
  for (const response of clients) response.write(': heartbeat\n\n');
}, 15000);

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? '端口 18765 已被占用；核对所属进程并复用已有服务，不要更换端口。'
    : error.message);
  watcher.close();
  clearInterval(heartbeat);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log('77记账 Web: ' + origin + '/web/index.html');
  console.log('USB: adb reverse tcp:18765 tcp:18765');
  console.log('CSS/images update in place; JS/HTML reload after editing ends.');
});

function close() {
  clearTimeout(changeTimer);
  clearInterval(heartbeat);
  watcher.close();
  for (const response of clients) response.end();
  server.close();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
