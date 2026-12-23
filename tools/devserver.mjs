// Tiny local dev server for renderer tests.
// - Serves the project folder statically.
// - POST /fixtures/<name>.json saves a JSON body to test/fixtures/<name>.json
//   (used to copy real diagram sources out of the sandbox for local testing).
// Listens on loopback only.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT ?? 5199);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  if (req.method === 'POST') {
    const m = url.pathname.match(/^\/fixtures\/([\w-]+)\.json$/);
    if (!m) return res.writeHead(404, cors).end();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString('utf8');
    JSON.parse(body); // validate
    await mkdir(join(root, 'test/fixtures'), { recursive: true });
    await writeFile(join(root, 'test/fixtures', `${m[1]}.json`), body);
    return res.writeHead(200, cors).end('saved');
  }
  const path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!path.startsWith(root)) return res.writeHead(403).end();
  try {
    const data = await readFile(path.endsWith('/') ? join(path, 'index.html') : path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream', ...cors }).end(data);
  } catch {
    res.writeHead(404, cors).end('not found');
  }
});
// Loopback only, IPv4 and IPv6 ("localhost" may resolve to either).
server.listen(port, '127.0.0.1', () => console.log(`devserver on http://127.0.0.1:${port}`));
createServer(server.listeners('request')[0]).listen(port, '::1').on('error', () => {});
