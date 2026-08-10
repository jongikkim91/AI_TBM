const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const fileName = 'aicctv웹페이지.html';
const port = 8765;

http.createServer((req, res) => {
  const requestPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const target = requestPath === '/' ? fileName : requestPath.replace(/^\//, '');
  const filePath = path.resolve(root, target);
  if (!filePath.startsWith(root) || !fs.existsSync(filePath)) {
    res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
    res.end('Not found');
    return;
  }
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
  fs.createReadStream(filePath).pipe(res);
}).listen(port, '127.0.0.1', () => {
  console.log(`AI CCTV page server: http://127.0.0.1:${port}/`);
});
