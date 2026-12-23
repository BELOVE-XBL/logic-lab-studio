/**
 * 零依赖本地静态服务器
 * 用法：node scripts/serve.mjs [--port 5173] [--host 127.0.0.1]
 * 默认仅绑定本机回环地址；如需手机/局域网访问可加 --host 0.0.0.0。
 * 不会自动打开浏览器窗口，避免打断当前工作。
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2'
};

export function startServer({ port = 5173, host = '127.0.0.1', root = PROJECT_ROOT, maxRetries = 20 } = {}) {
  const resolvedRoot = path.resolve(root);

  const server = http.createServer((req, res) => {
    try {
      // 直接基于原始 req.url 解析路径（不使用 new URL，防止客户端 URL 解析器预先归一化掉 ../ 而掩盖穿越尝试）
      const rawTarget = req.url || '/';
      const qIndex = rawTarget.indexOf('?');
      const rawPathPart = (qIndex === -1 ? rawTarget : rawTarget.slice(0, qIndex)) || '/';
      let pathname = decodeURIComponent(rawPathPart.replace(/\\/g, '/'));

      // 屏蔽隐藏目录（如 .git）直接访问
      const segments = pathname.split('/').filter(Boolean);
      if (segments.some((s) => s.startsWith('.'))) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('403 Forbidden');
        return;
      }

      if (pathname.endsWith('/')) pathname += 'index.html';
      const fullPath = path.resolve(resolvedRoot, `.${pathname}`);
      if (fullPath !== resolvedRoot && !fullPath.startsWith(resolvedRoot + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('403 Forbidden');
        return;
      }

      fs.stat(fullPath, (err, stat) => {
        let target = fullPath;
        if (!err && stat.isDirectory()) target = path.join(fullPath, 'index.html');
        fs.readFile(target, (readErr, data) => {
          if (readErr) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('404 Not Found');
            return;
          }
          const ext = path.extname(target).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
            'X-Content-Type-Options': 'nosniff'
          });
          res.end(data);
        });
      });
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('400 Bad Request');
    }
  });

  return new Promise((resolve, reject) => {
    let currentPort = Number(port);
    let attempts = 0;

    const tryListen = () => {
      server.listen(currentPort, host);
    };

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && attempts < maxRetries) {
        attempts += 1;
        currentPort += 1;
        tryListen();
      } else {
        reject(err);
      }
    });

    server.on('listening', () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : currentPort;
      resolve({
        server,
        port: actualPort,
        host,
        url: `http://${host === '0.0.0.0' ? 'localhost' : host}:${actualPort}/`,
        close: () => new Promise((res) => server.close(() => res()))
      });
    });

    tryListen();
  });
}

function parseArgs(argv) {
  let port = Number(process.env.PORT) || 5173;
  let host = '127.0.0.1';
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) { port = Number(argv[++i]); }
    else if (argv[i] === '--host' && argv[i + 1]) { host = argv[++i]; }
  }
  return { port, host };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port, host } = parseArgs(process.argv);
  startServer({ port, host })
    .then((info) => {
      console.log('\nLogicLab Studio 已启动（后台运行，不会自动弹出浏览器窗口）');
      console.log(`  本机访问：${info.url}`);
      if (host === '0.0.0.0') {
        const nets = os.networkInterfaces();
        for (const list of Object.values(nets)) {
          for (const net of list || []) {
            if (net.family === 'IPv4' && !net.internal) console.log(`  局域网访问（手机/平板）：http://${net.address}:${info.port}/`);
          }
        }
      }
      console.log('  按 Ctrl+C 停止服务器\n');
    })
    .catch((err) => {
      console.error('服务器启动失败：', err.message);
      process.exit(1);
    });
}
