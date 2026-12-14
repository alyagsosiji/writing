import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

const server = http.createServer((req, res) => {
  if (!req.url) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  let pathname;
  let decodedRawPath;
  try {
    const rawPath = req.url.split(/[?#]/)[0];
    decodedRawPath = decodeURIComponent(rawPath);
    const parsed = new URL(req.url, `http://localhost:${PORT}`);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    res.writeHead(400);
    res.end('Invalid URL');
    return;
  }

  if (/(^|[/\\])\.\.([/\\]|$)/.test(decodedRawPath)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (pathname === '/') pathname = '/index.html';

  const relPath = pathname.replace(/^[/\\]+/, '');
  if (/(^|[/\\])\.(?!well-known([/\\]|$))/.test(relPath)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const filePath = path.resolve(__dirname, relPath);
  if (filePath !== __dirname && !filePath.startsWith(__dirname + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parts.length === 2 && parts[0] === ''
        ? Math.max(0, stats.size - parseInt(parts[1], 10))
        : parseInt(parts[0], 10);
      const end = parts.length === 2 && parts[0] !== '' && parts[1]
        ? parseInt(parts[1], 10)
        : stats.size - 1;
      if (parts.length !== 2 || Number.isNaN(start) || Number.isNaN(end) || start < 0 || end < start || start >= stats.size || end >= stats.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stats.size}` });
        res.end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stats.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Marizon static server listening on http://localhost:${PORT}`);
});
