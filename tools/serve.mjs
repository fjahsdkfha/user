import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
export const serve = (port = 0) => new Promise((ok, no) => {
  const srv = http.createServer((q, r) => {
    const n = (q.url.split('?')[0].slice(1) || 'guarded.html');
    if (!/^(baseline|bare|guarded|human-test)\.html$/.test(n)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(readFileSync(dist + n));
  }).on('error', no).listen(port, '127.0.0.1', () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(8080)).url + '/guarded.html');
