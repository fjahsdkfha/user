// HTTP + 웹소켓. 정적 파일은 서명된 온라인 빌드 하나뿐이고, 소스·소스맵·판정기는 어떤 주소로도 나가지 않는다.
import http from 'node:http';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { mac, macEq, hashText } from '../src/guard/mac.js';
import { Run } from './run.js';
import { Recycled } from './recycled.js';
import { sha } from './release.js';
const int = () => randomBytes(4).readInt32LE(0), LAUNCH_MS = 10 * 60e3;
const WHY = { late: '연결이 느려 판을 끝냈습니다. 기록하지 않았습니다' }, NOT = '서버가 이 판을 확인하지 못해 기록하지 않았습니다'; // 자세한 까닭은 알려 주지 않는다: 알려 주면 봇을 고치는 데 쓰인다
/** 시간당 n 번 */
class Limit { constructor(n, ms) { this._n = n; this._ms = ms; this._m = new Map(); } hit(k, now) { let e = this._m.get(k); if (!e || now - e.t > this._ms) { if (this._m.size > 50000) this._m.clear(); this._m.set(k, (e = { t: now, n: 0 })); } return ++e.n > this._n; } }
/** builds: [{ id, key, authHash, auth, html }] */
export function createApp({ builds, judge = {}, store, secret, trustProxy = false, rotateMs = 30 * 60e3, log = () => {}, now = Date.now, recycled = new Recycled(), limits = {} }) {
  const L = { loads: 60, runs: 60, conns: 6, ...limits }, loads = new Limit(L.loads, 60e3), starts = new Limit(L.runs, 3600e3), startsIp = new Limit(L.runs * 5, 3600e3), conns = new Map(), active = new Map(), used = new Map(), born = now();
  const mark = (kind, v) => createHmac('sha256', secret).update(kind + ':' + v).digest('base64url').slice(0, 32), same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const make = (kind, o) => { const v = Buffer.from(JSON.stringify(o)).toString('base64url'); return v + '.' + mark(kind, v); };
  const read = (kind, t) => { if (typeof t !== 'string' || t.length > 400) return null; const i = t.indexOf('.'), v = t.slice(0, i); if (i < 1 || !same(mark(kind, v), t.slice(i + 1))) return null; try { return JSON.parse(Buffer.from(v, 'base64url').toString()); } catch { return null; } };
  const slot = () => Math.floor((now() - born) / rotateMs), current = () => builds[slot() % builds.length];
  const live = (id) => { const k = slot(); return [k, k - 1].some((q) => q >= 0 && builds[q % builds.length].id === id) ? builds.find((b) => b.id === id) : null; }; // 지금과 직전 빌드만 받는다
  const ipOf = (q) => (trustProxy && q.headers['x-forwarded-for']?.split(',').pop().trim()) || q.socket.remoteAddress, https = (q) => trustProxy && q.headers['x-forwarded-proto'] === 'https';
  const player = (q) => read('player', /(?:^|; )pid=([^;]+)/.exec(q.headers.cookie || '')?.[1])?.p;
  for (const b of builds) { const inline = (tag) => [...b.html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => `'sha256-${sha(m[1], 'base64')}'`).join(' '); b.csp = `default-src 'none'; script-src ${inline('script')}; style-src ${inline('style')}; worker-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`; }

  const srv = http.createServer({ maxHeaderSize: 8192, requestTimeout: 10e3 }, (q, r) => {
    const url = q.url.split('?')[0], head = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin' };
    if (https(q)) head['strict-transport-security'] = 'max-age=31536000';
    const end = (code, type, body) => { r.writeHead(code, { ...head, 'content-type': type + '; charset=utf-8' }); r.end(q.method === 'HEAD' ? undefined : body); };
    if (q.method !== 'GET' && q.method !== 'HEAD') return end(405, 'text/plain', '');
    if (loads.hit(ipOf(q), now())) return end(429, 'text/plain', '요청이 너무 많습니다. 잠시 뒤에 다시 열어 주세요');
    if (url === '/api/board') return end(200, 'application/json', JSON.stringify(store.board()));
    if (url !== '/') return end(404, 'text/plain', '없는 주소입니다');
    let p = player(q); if (!p) { p = randomBytes(12).toString('base64url'); head['set-cookie'] = `pid=${make('player', { p })}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict${https(q) ? '; Secure' : ''}`; }
    const b = current(); head['content-security-policy'] = b.csp;
    end(200, 'text/html', b.html.replace('@LAUNCH@', make('launch', { b: b.id, p, x: now() + LAUNCH_MS, n: randomBytes(9).toString('base64url') })));
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  srv.on('upgrade', (q, sock, head) => {
    const ip = ipOf(q), deny = (c) => { sock.end(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`); }; sock.on('error', () => {});
    const from = (() => { try { return new URL(q.headers.origin).host; } catch { return null; } })(), p = player(q);
    if (q.url !== '/play' || from !== q.headers.host || !p) return deny('403 Forbidden');
    if ((conns.get(ip) || 0) >= L.conns) return deny('429 Too Many Requests');
    conns.set(ip, (conns.get(ip) || 0) + 1); let freed = false; sock.once('close', () => { if (freed) return; freed = true; const n = conns.get(ip) - 1; if (n) conns.set(ip, n); else conns.delete(ip); });
    wss.handleUpgrade(q, sock, head, (ws) => serve(ws, p, ip));
  });
  function serve(ws, p, ip) {
    const nonce = [int(), int()], say = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
    const c = { ws, p, key: null, build: null, run: null, ask: null, askAt: 0, budget: 60, at: now(), say }; ws.isAlive = true;
    const hello = setTimeout(() => { if (!c.key) ws.close(4001); }, 10e3);
    say({ t: 'hello', nonce });
    c.end = () => { // 판을 마치고 결과를 저장한다
      const run = c.run; if (!run?.done || c.closing) return; c.closing = true; const d = run.done; active.delete(p); c.run = null; c.ask = null;
      const again = recycled.judge(d.record.rle); d.evidence.traces = again.n; d.evidence.recycled = again.hit; if (again.bad && d.status !== 'rejected') { d.status = 'rejected'; d.reason = 'recycled-hand'; }
      if (d.sum.tick > 0) store.add({ t: 'run', id: run.id, at: new Date(now()).toISOString(), player: p, build: c.build.id, status: d.status, reason: d.reason, touch: d.touch, sum: d.sum, evidence: d.evidence, record: d.record });
      log({ id: run.id, player: p.slice(0, 4), status: d.status, reason: d.reason, score: d.sum.score, again: `${d.evidence.recycled}/${d.evidence.traces}` });
      say({ t: 'end', ok: d.status === 'accepted', sum: d.sum, note: d.status === 'accepted' ? '' : WHY[d.reason] || NOT, ...store.of(p) }); c.closing = false;
    };
    ws.on('message', (data, binary) => {
      const n = now(); c.budget = Math.min(60, c.budget + (n - c.at) * 0.04); c.at = n; if (--c.budget < 0) return ws.close(4008);
      if (binary) { if (!c.run || data.length % 4) return; c.run.chunk(new Int32Array(new Uint8Array(data).buffer), n); return c.end(); }
      let d; try { d = JSON.parse(data); } catch { return ws.close(4000); } if (!d || typeof d !== 'object') return ws.close(4000);
      if (d.t === 'hi' && !c.key) {
        const l = read('launch', d.launch), b = l && live(l.b); for (const [k, x] of used) if (x < n) used.delete(k);
        if (!l || l.p !== p || l.x < n || used.has(l.n) || !b) return ws.close(4003); used.set(l.n, l.x);
        const key = mac(mac(b.key, b.authHash), nonce); if (!macEq(d.m, mac(key, [1]))) return ws.close(4004);
        c.key = key; c.build = b; clearTimeout(hello); return say({ t: 'ok', ...store.of(p) });
      }
      if (!c.key) return ws.close(4001);
      if (d.t === 'begin' && !c.run) {
        if (active.has(p)) return say({ t: 'busy', note: '다른 창에서 이미 플레이하고 있습니다' });
        if (starts.hit(p, n) || startsIp.hit(ip, n)) return say({ t: 'busy', note: '한 시간에 시작할 수 있는 판 수를 넘었습니다' });
        const seed = [int(), int()]; c.run = new Run({ id: randomBytes(12).toString('base64url'), seed, key: mac(c.key, seed), now: n, rand: int, judge }); active.set(p, c); c.askAt = n + randomInt(2000, 9000); say({ t: 'run', seed }); return pump(c, n);
      }
      if (d.t === 'stop' && c.run) { c.run.finish(null); return c.end(); }
      if (d.t === 'flag' && c.run) { c.run.finish('client:' + String(d.why).slice(0, 40)); return c.end(); }
      if (d.t === 'p' && c.run && c.ask) { if (!macEq(d.m, c.ask.m)) { c.run.finish('integrity'); return c.end(); } c.ask = null; c.askAt = n + randomInt(5000, 20000); }
    });
    ws.on('close', () => { clearTimeout(hello); if (c.run) { c.run.finish('late'); c.end(); } });
    ws.on('error', () => {});
  }
  function pump(c, n) {
    const e = c.run.release(n); if (e.length) c.say({ t: 'e', e });
    // 실행 중인 워커에게 "지금 정한 값"으로 자기 소스 전체를 해시해 보라고 한다. 미리 계산해 둔 답은 쓸 수 없다
    if (c.ask && n > c.ask.x) c.run.finish('integrity'); else if (!c.ask && n > c.askAt) { const q = [int(), int()]; c.ask = { m: hashText(q, c.build.auth), x: n + 5000 }; c.say({ t: 'c', q }); }
    c.end();
  }
  const beat = setInterval(() => { const n = now(); for (const c of active.values()) try { pump(c, n); } catch (x) { log({ error: x.message }); c.ws.terminate(); } }, 15);
  srv.on('close', () => clearInterval(beat));
  return { srv, wss, close: () => { for (const w of wss.clients) w.terminate(); srv.close(); } };
}
