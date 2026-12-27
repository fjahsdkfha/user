/* global __KEY__, __BUILD__, __w */
// 온라인용 워커. 서버가 정답을 갖고 있고, 여기서는 화면을 그리려고 같은 계산을 따라 할 뿐이다.
// 행동 판정 규칙과 문턱값은 이 파일에 들어 있지 않다(서버에만 있다).
import { S, FP, TICK_MS, stateHash, summary } from '../sim/core.js';
import { Sim, CHUNK, ghostSeed, applyMsg, newHand } from '../sim/epoch.js';
import { SealedStore } from '../guard/store.js';
import { ghosts, dummies } from '../guard/behavior.js';
import { mac, macEq, hashText } from '../guard/mac.js';
import { firstHook, workerNatives, displaced, sourceOf } from '../guard/natives.js';
import { draw } from './render.js';
const KEY = __KEY__, SLOW = 112;
const now = performance.now.bind(performance), later = self.setTimeout.bind(self), raf = self.requestAnimationFrame ? self.requestAnimationFrame.bind(self) : (f) => later(f, 16), send = self.postMessage.bind(self);
const rand = () => crypto.getRandomValues(new Int32Array(1))[0];
let g, s, sim, ws, text, netKey, runKey, ents = [], gSeed = 0, key = KEY, seq = 0, state = 'boot', title = '', note = '', hand = newHand(), shot = 0, last = 0, acc = 0, batch = [], sentAt = 0, ending = false;
const net = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
function voidRun(why) { if (state === 'void' || state === 'lost') return; net({ t: 'flag', why }); state = 'void'; title = '이 판은 무효입니다'; note = '변조 감지: ' + why; send({ t: 'void', reason: why }); }
function lost(why) { if (state === 'void' || state === 'lost') return; state = 'lost'; title = '서버와 연결이 끊겼습니다'; note = why; send({ t: 'lost', reason: why }); }
const guardCall = (f) => { try { s ? s.use(f) : f(); } catch (e) { voidRun('fault:' + (e && e.message)); } };

function begin(seed) {
  runKey = mac(netKey, seed); gSeed = ghostSeed(seed); ents = []; batch = []; s = new SealedStore(rand(), voidRun); sim = new Sim(s, (j) => ents[j]); s.close(); state = 'run'; ending = false; acc = 0; last = sentAt = now();
}
function flush() {
  if (!batch.length) return; const t = s.get(S.TICK), n = now(), j = Math.ceil(t / CHUNK) - 1;
  const w = [j, batch.length, j && n - sentAt > SLOW ? 1 : 0, stateHash(s), ...batch]; sentAt = n; batch = []; ws.send(Int32Array.from([...w, ...mac(runKey, w)]));
}
function finish() { if (state !== 'run' || ending) return; ending = true; flush(); net({ t: 'stop' }); }
function tick() {
  const input = hand.w, sh = s.get(S.SHOTS); sim.step(input); batch.push(input); s.reseal();
  if (s.get(S.SHOTS) !== sh) shot = 5; else if (shot) shot--;
  const t = s.get(S.TICK); if (t % 3 === 0) send({ t: 'hud', ...summary(s) });
  if (t % CHUNK === 0) flush();
  if (s.get(S.OVER)) { send({ t: 'hud', ...summary(s) }); finish(); }
}
function loop() {
  const n = now(), dt = Math.min(250, n - last); last = n;
  if (state === 'run' && !ending) guardCall(() => {
    // 게임 속도는 서버가 난수를 보내 주는 속도로 정해진다. 밀렸으면 조금 빨리 따라잡고, 아직 안 왔으면 기다린다
    const ahead = ents.length * CHUNK - s.get(S.TICK); acc = Math.min(acc + dt * (ahead > 15 ? 1 + Math.min(1.5, (ahead - 15) / 30) : 1), TICK_MS * 12);
    while (acc >= TICK_MS && state === 'run' && !ending) { if (s.get(S.TICK) >= ents.length * CHUNK) { acc = Math.min(acc, TICK_MS); break; } acc -= TICK_MS; tick(); }
  });
  later(loop, 6);
}
function paint() {
  if (s) {
    const show = () => draw(g, s, { shot, message: state === 'run' ? null : { bad: state !== 'over', title: state === 'over' ? (s.get(S.OVER) ? '사망' : '종료') : title, sub: state === 'over' ? `점수 ${s.get(S.SCORE)} · 화면을 누르거나 Enter 로 다시 시작` : note }, ghostList: ghosts(gSeed, s.get(S.TICK), s.get(S.X) / FP, s.get(S.Y) / FP), dummyList: dummies(gSeed, s.get(S.TICK)) });
    try { s.use(show); } catch (e) { voidRun('render:' + e.message); }
  }
  raf(paint);
}
const FLAG = 1, END = 4, START = 5, FLAGS = { 1: 'main-hook', 2: 'synthetic-input' };
function onMain(w, m) {
  if (!macEq(mac(key, w), m)) return voidRun('bad-message'); if (w[1] !== seq + 1) return voidRun('replayed-message'); seq = w[1];
  applyMsg(hand, w[0], w[2]);
  if (w[0] === FLAG) voidRun(FLAGS[w[2]] || 'main-flag'); else if (w[0] === END) guardCall(finish); else if (w[0] === START && (state === 'ready' || state === 'over')) net({ t: 'begin' });
}
function onServer(d, up) {
  if (d.t === 'hello') { netKey = mac(up, d.nonce); net({ t: 'hi', launch, m: mac(netKey, [1]) }); }
  else if (d.t === 'ok') { state = 'ready'; const nonce = [rand(), rand()], k = mac(recKey, [...mainNonce, ...nonce]); key = k; send({ t: 'ready', nonce, m: mac(k, [1, 2, 3]), best: d.best, gold: d.gold, bad: [] }); }
  else if (d.t === 'run') begin(d.seed);
  else if (d.t === 'e') { if (state === 'run') for (const [j, v] of d.e) if (j === ents.length) ents.push(v); }
  else if (d.t === 'c') net({ t: 'p', m: hashText(d.q, text) });
  else if (d.t === 'busy') send({ t: 'over', note: d.note });
  else if (d.t === 'end' && state !== 'void') { if (state === 'run') state = 'over'; send({ t: 'over', note: d.note, ok: d.ok, best: d.best, gold: d.gold }); }
}
let launch, mainNonce, recKey;
function boot(d) {
  g = d.canvas.getContext('2d'); launch = d.launch; mainNonce = d.nonce;
  const h = firstHook(workerNatives()); if (h) return voidRun('worker-hook:' + h);
  text = sourceOf(__w); if (displaced(text, () => new Error('@@A'), '@@A')) return voidRun('worker-displaced');
  recKey = mac(KEY, hashText(KEY, text));
  ws = new WebSocket(d.ws); const up = recKey;
  ws.onmessage = (e) => { let o; try { o = JSON.parse(e.data); } catch { return; } onServer(o, up); };
  ws.onclose = (e) => lost(e.code === 4003 ? '페이지가 오래되었습니다. 새로고침해 주세요' : '새로고침하면 다시 연결합니다');
  const again = () => { const k = firstHook(workerNatives()); if (k) voidRun('worker-hook:' + k); else later(again, 1500); }; later(again, 1500);
}
self.onmessage = (e) => {
  if (!e.isTrusted) return voidRun('synthetic-message'); const d = e.data;
  if (d.t === 'boot' && state === 'boot') { state = 'link'; try { boot(d); } catch (x) { voidRun('boot:' + x.message); } loop(); paint(); } else if (d.w) onMain(d.w, d.m);
};
