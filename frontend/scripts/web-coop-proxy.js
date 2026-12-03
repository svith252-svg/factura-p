const http = require('node:http');
const net = require('node:net');

const PUBLIC_PORT = 8081;
const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = 8082;

const server = http.createServer((req, res) => {
  const options = {
    hostname: TARGET_HOST,
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: {
      ...req.headers,
      host: `${TARGET_HOST}:${TARGET_PORT}`,
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    const headers = {
      ...proxyRes.headers,
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-embedder-policy': 'credentialless',
      'cross-origin-resource-policy': 'cross-origin',
    };
    res.writeHead(proxyRes.statusCode || 200, headers);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end(`Esperando a Metro Bundler en ${TARGET_HOST}:${TARGET_PORT}: ${err.message}`);
  });

  req.pipe(proxyReq, { end: true });
});

server.on('upgrade', (req, socket, head) => {
  const targetSocket = net.connect(TARGET_PORT, TARGET_HOST, () => {
    let rawHeaders = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i];
      const val = name.toLowerCase() === 'host' ? `${TARGET_HOST}:${TARGET_PORT}` : req.rawHeaders[i + 1];
      rawHeaders += `${name}: ${val}\r\n`;
    }
    rawHeaders += '\r\n';
    targetSocket.write(rawHeaders);
    if (head && head.length > 0) targetSocket.write(head);
    targetSocket.pipe(socket);
    socket.pipe(targetSocket);
  });

  targetSocket.on('error', () => socket.destroy());
  socket.on('error', () => targetSocket.destroy());
});

server.listen(PUBLIC_PORT, '127.0.0.1', () => {
  console.log(`Proxy COOP/COEP activo en http://localhost:${PUBLIC_PORT} -> http://${TARGET_HOST}:${TARGET_PORT}`);
});
