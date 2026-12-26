/* global __KEY__, __w */
// 증인 워커: 권위 워커와 같은 입력으로 따로 시뮬레이션해 해시를 대조한다.
// 어느 값이 어떻게 바뀌었는지 몰라도, 한쪽만 바뀌면 반드시 어긋난다.
import { S, CHUNK, stateHash, validInput } from '../sim/core.js';
import { Sim, ghostSeed } from '../sim/epoch.js';
import { SealedStore } from '../guard/store.js';
import { Behavior } from '../guard/behavior.js';
import { MAX_MS } from '../guard/reflex.js';
import { mac, macEq, hashText } from '../guard/mac.js';
import { firstHook, workerNatives, displaced, sourceOf } from '../guard/natives.js';
import { DriftMeter } from '../guard/clock.js';
import { RunLog, seal } from '../guard/record.js';
const KEY = __KEY__;
const now = performance.now.bind(performance), send = self.postMessage.bind(self);
let key, recKey, s, sim, b, log, drift, bad = null, t0 = 0, ticks = 0, budget = 0, lastStamp = 0;
const fail = (reason) => { if (!bad) { bad = reason; send({ t: 'bad', reason }); } };
const rand = () => crypto.getRandomValues(new Int32Array(1))[0];

function onBatch({ w, m }) {
  if (!macEq(mac(key, w), m)) return fail('witness-message');
  const n = now();
  if (drift.add(n, w[1] / 8)) return fail('clock-witness');
  // 틱 예산: 실제로 흐른 시간보다 많은 틱을 진행할 수 없다
  budget = Math.min(budget + (n - t0) / (1000 / 60) * 1.03, 90); t0 = n;
  const end = 4 + w[3], stamp = w[1] / 8;
  for (let i = end; i < w.length; i++) { const e = log.ent; if (e.length > 1 && w[i] === e[e.length - 1] && w[i] === e[e.length - 2]) return fail('entropy'); e.push(w[i]); }
  for (let i = 4; i < end; i++) {
    const input = w[i];
    if (!validInput(input)) return fail('bad-input');
    if (ticks % CHUNK === 0 && ticks / CHUNK >= log.ent.length) return fail('entropy');
    b.observe(s, input, log.ent[ticks / CHUNK]); sim.step(input); log.push(input); ticks++; budget--;
  }
  s.reseal();
  if (ticks % CHUNK === 0 && w[3]) { const ms = w[3] === CHUNK ? stamp - lastStamp : 999; b.reflex.wall(ms); if (ms > MAX_MS) log.slow.push(ticks / CHUNK - 1); } lastStamp = stamp;
  if (budget < -30) return fail('tick-rate');
  if (w[0] !== s.get(S.TICK) || w[2] !== stateHash(s)) return fail('state-mismatch');
  if (!__TEST__ && ticks % 30 < 6) { const v = b.verdict(); if (v) return fail(v); }
  send({ t: 'ack', tick: w[0], ok: 1, m: mac(key, [w[0], 1]) });
}
self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.t === 'init') {
      const h = firstHook(workerNatives()); if (h) fail('witness-hook:' + h);
      const text = sourceOf(__w); if (displaced(text, () => new Error('@@W'), '@@W')) fail('witness-displaced');
      const own = hashText(KEY, text);
      send({ t: 'hi', m: mac(mac(KEY, own), d.nonce) });
    } else if (d.t === 'key' && !key) { key = d.key; recKey = d.recKey; }
    else if (d.t === 'begin') {
      if (!macEq(d.m, mac(key, [...d.seed, 77]))) return fail('witness-message');
      s = new SealedStore(rand(), fail); log = new RunLog(d.seed); const L = log; sim = new Sim(s, (j) => L.ent[j]); b = new Behavior(ghostSeed(d.seed)); s.close(); lastStamp = -1e9; drift = new DriftMeter(); t0 = now(); budget = 30; ticks = 0;
    } else if (d.t === 'b' && !bad) s.use(() => onBatch(d));
    else if (d.t === 'stop') bad ||= 'stopped';
    else if (d.t === 'seal' && !bad) { const v = __TEST__ ? null : b.verdict(); if (v) fail(v); else send({ t: 'sealed', record: seal(recKey, log, s.use(() => stateHash(s))) }); }
  } catch (x) { fail('witness-fault:' + x.message); }
};
