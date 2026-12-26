/* global __GUARD__, __KEY__, __WITNESS_SRC__, __w */
// 권위 워커: 게임 상태의 유일한 소유자. 메인 스레드에는 픽셀과 HUD 숫자만 나간다.
import { S, FP, TICK_MS, PlainStore, stateHash, summary } from '../sim/core.js';
import { Sim, EPOCH, REVEAL_LAG, CHUNK, ghostSeed, applyMsg, newHand } from '../sim/epoch.js';
import { SealedStore } from '../guard/store.js';
import { ghosts, dummies } from '../guard/behavior.js';
import { mac, macEq, hashText } from '../guard/mac.js';
import { firstHook, workerNatives, displaced, sourceOf } from '../guard/natives.js';
import { DriftMeter, TimerProbe, METRONOME } from '../guard/clock.js';
import { verify, RunLog, seal } from '../guard/record.js';
import { draw } from './render.js';
const G = __GUARD__, KEY = __KEY__;
const now = performance.now.bind(performance), later = self.setTimeout.bind(self), raf = self.requestAnimationFrame ? self.requestAnimationFrame.bind(self) : (f) => later(f, 16), send = self.postMessage.bind(self);
const rand = () => crypto.getRandomValues(new Int32Array(1))[0];

let g, s, sim, seed, seq = 0, epochs = [], gSeed = 0, key = KEY, recKey = KEY, state = 'boot', reason = '', hand = newHand(), shot = 0;
let last = 0, acc = 0, paused = false, batch = [], fresh = [], witness, lastAck = 0, log, ending = false, saves = [], last1 = null;
const mainClock = new DriftMeter(), ownClock = new DriftMeter();

function voidRun(why) {
  if (state === 'void') return;
  state = 'void'; reason = why; send({ t: 'void', reason: why });
  witness?.postMessage({ t: 'stop' });
}
const guardCall = (f) => { try { G && s ? s.use(f) : f(); } catch (e) { voidRun('fault:' + (e && e.message)); } };

function begin() {
  seed = G ? mac([rand(), rand()], [rand(), now() * 1000]) : [rand(), rand()]; gSeed = ghostSeed(seed); epochs = [];
  s = G ? new SealedStore(rand(), voidRun) : new PlainStore();
  log = new RunLog(seed); const L = log; sim = new Sim(s, (j) => L.ent[j] ?? draw1(j), G); batch = []; if (G) s.close(); state = 'run'; ending = false; acc = 0; last = now(); lastAck = now();
  if (G) witness.postMessage({ t: 'begin', seed, m: mac(key, [...seed, 77]) });
}
/** 구간 난수는 그 구간이 시작되는 순간에 뽑는다. 미리 만들어 두지 않으므로 메모리를 읽어도 미래를 알 수 없다 */
function draw1(j) { const e = rand(); log.ent[j] = e; fresh.push(e); return e; }
function flush() {
  if (!G) return;
  const w = Int32Array.from([s.get(S.TICK), Math.round(now() * 8) | 0, stateHash(s), batch.length, ...batch, ...fresh]); batch = []; fresh = [];
  witness.postMessage({ t: 'b', w, m: mac(key, w) });
}
function finish() {
  if (state !== 'run' || ending) return; ending = true;
  if (G) { flush(); witness.postMessage({ t: 'seal' }); } else done({ ...seal(KEY, log, stateHash(s)), sum: summary(s) });
}
function done(record) { state = 'over'; guardCall(() => send({ t: 'over', sum: summary(s), record })); last1 = record; }
function report(r) { saves.push(r); send({ t: 'saves', ...tally() }); }
function tally() {
  let best = 0, gold = 0; const ids = new Set(), bad = [];
  for (const r of saves) {
    const v = G ? verify(recKey, r, __TEST__) : r.sum;
    if (v.bad) { bad.push(v.bad); continue; }
    if (G) { const id = r.seed.join() + ':' + r.ticks + ':' + r.hash; if (ids.has(id)) { bad.push('duplicate'); continue; } ids.add(id); }
    best = Math.max(best, v.score); gold += v.gold;
  }
  return { best, gold, bad };
}

function tick() {
  const input = hand.w, sh = s.get(S.SHOTS);
  if (G) { const t = s.get(S.TICK); if (t % EPOCH === 0) epochs.push({ inputs: [], seqs: [] }); const e = epochs[epochs.length - 1]; e.inputs.push(input); e.seqs.push(seq); }
  sim.step(input); log.push(input); if (G) { batch.push(input); s.reseal(); }
  if (s.get(S.SHOTS) !== sh) shot = 5; else if (shot) shot--;
  const t = s.get(S.TICK);
  if (t % 6 === 0) flush();
  if (t % 3 === 0) send({ t: 'hud', ...summary(s) });
  if (G && t % EPOCH === 0 && t / EPOCH >= REVEAL_LAG) { const k = t / EPOCH - REVEAL_LAG; send({ t: 'reveal', k, ents: log.ent.slice(k * EPOCH / CHUNK, (k + 1) * EPOCH / CHUNK), ...epochs[k] }); epochs[k] = null; }
  if (s.get(S.OVER)) { send({ t: 'hud', ...summary(s) }); finish(); }
}
function loop() {
  const n = now(); let dt = n - last; last = n;
  if (dt > 250) dt = 0; // 절전/프리즈: 건너뛴 시간은 플레이로 치지 않는다
  if (state === 'run' && !paused && !ending) {
    acc = Math.min(acc + dt, TICK_MS * 4);
    while (acc >= TICK_MS && state === 'run' && !ending) { acc -= TICK_MS; guardCall(tick); }
  }
  if (G && state === 'run') {
    if (paused && n - lastFlush > 100) { lastFlush = n; guardCall(flush); }
    if (n - lastAck > 3000) voidRun('witness-lost');
    if (n - lastBeat > 5000) voidRun('metronome-lost');
  }
  later(loop, 6);
}
let lastFlush = 0, lastBeat = 0;
function paint() {
  if (s) {
    const score = G ? s.use(() => s.get(S.SCORE)) : s.get(S.SCORE), dead = G ? s.use(() => s.get(S.OVER)) : s.get(S.OVER);
    const message = state === 'void' ? { bad: true, title: '이 판은 무효입니다', sub: '변조 감지: ' + reason }
      : state === 'over' ? { title: dead ? '사망' : '종료', sub: `점수 ${score} · 화면을 누르거나 Enter 로 다시 시작` } : null;
    const show = () => draw(g, s, { shot, message, ghostList: G ? ghosts(gSeed, s.get(S.TICK), s.get(S.X) / FP, s.get(S.Y) / FP) : [], dummyList: G ? dummies(gSeed, s.get(S.TICK)) : null });
    try { G ? s.use(show) : show(); } catch (e) { voidRun('render:' + e.message); }
  }
  raf(paint);
}

const FLAG = 1, PAUSE = 2, RESUME = 3, END = 4, START = 5, KEEP = 6;
const FLAGS = { 1: 'main-hook', 2: 'synthetic-input' };
function onMain(w, m) {
  if (G) {
    if (!macEq(mac(key, w), m)) return voidRun('bad-message');
    if (w[1] !== seq + 1) return voidRun('replayed-message');
    seq = w[1];
    if (mainClock.add(now(), w[3] / 8)) return voidRun('clock-main');
  }
  const p = w[2];
  applyMsg(hand, w[0], p);
  switch (w[0]) {
    case FLAG: voidRun(FLAGS[p] || 'main-flag'); break;
    case PAUSE: paused = true; break;
    case RESUME: paused = false; break;
    case END: guardCall(finish); break;
    case KEEP: if (last1) report(last1); last1 = null; break; // 메인이 다시 검증하고 저장한 기록만 합산한다
    case START: if (state === 'ready' || state === 'over') begin(); break;
  }
}
async function boot(d) {
  g = d.canvas.getContext('2d'); saves = d.saves || [];
  if (G) {
    const h = firstHook(workerNatives()); if (h) return voidRun('worker-hook:' + h);
    const text = sourceOf(__w); if (displaced(text, () => new Error('@@A'), '@@A')) return voidRun('worker-displaced');
    const own = hashText(KEY, text);
    recKey = mac(KEY, own); const nonce = [rand(), rand()];
    key = mac(recKey, [...d.nonce, ...nonce]);
    const wSrc = __WITNESS_SRC__;
    witness = new Worker(URL.createObjectURL(new Blob([wSrc], { type: 'text/javascript' })));
    witness.onerror = () => voidRun('witness-error');
    const wHash = hashText(KEY, wSrc.slice(0, wSrc.lastIndexOf('\n'))), wn = [rand(), rand()];
    await new Promise((ok) => {
      witness.onmessage = (e) => {
        const r = e.data;
        if (r.t === 'hi') { if (!macEq(r.m, mac(mac(KEY, wHash), wn))) voidRun('witness-tamper'); witness.postMessage({ t: 'key', key, recKey }); ok(); }
        else if (r.t === 'ack') { if (macEq(r.m, mac(key, [r.tick, r.ok])) && r.ok) lastAck = now(); }
        else if (r.t === 'bad') voidRun(r.reason);
        else if (r.t === 'sealed' && state === 'run') done(r.record);
      };
      witness.postMessage({ t: 'init', nonce: wn });
    });
    const probe = new TimerProbe(voidRun), metro = new Worker(URL.createObjectURL(new Blob([METRONOME], { type: 'text/javascript' })));
    metro.onmessage = (e) => { lastBeat = now(); probe.add(+e.data || 0); }; lastBeat = now();
    const again = () => { const k = firstHook(workerNatives()); if (k) voidRun('worker-hook:' + k); else later(again, 1500); }; later(again, 1500);
    if (state === 'void') return;
    state = 'ready'; send({ t: 'ready', nonce, m: mac(key, [1, 2, 3]), ...tally() });
  } else { state = 'ready'; send({ t: 'ready', ...tally() }); }
}
self.onmessage = (e) => {
  if (!e.isTrusted) return voidRun('synthetic-message');
  if (G && state === 'run' && e.timeStamp > 0 && ownClock.add(now(), e.timeStamp)) return voidRun('clock-event');
  const d = e.data;
  if (d.t === 'boot' && state === 'boot') { boot(d).catch((x) => voidRun('boot:' + x.message)); loop(); paint(); } else if (d.w) onMain(d.w, d.m);
};
