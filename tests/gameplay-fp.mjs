// 실제 게임(마인크래프트) 중에 기록된 마우스로 오탐 측정: node tests/gameplay-fp.mjs <60Hz 좌표 폴더> <i/n>
// 시점 이동을 화면 커서로 옮기고(가장자리에서 되튐), 적이 가까우면 누르고 있는 것으로 친다. 60Hz 좌표는 README 의 자료에서 만든다.
import { readFileSync, readdirSync } from 'node:fs'; import { PlainStore, S, CHUNK, pack } from '../src/sim/core.js'; import { Sim, ghostSeed } from '../src/sim/epoch.js'; import { Behavior } from '../src/guard/behavior.js'; import { lcg } from './players.mjs';
const [, , dir, shard = '0/1'] = process.argv, [si, sn] = shard.split('/').map(Number), tri = (v, m) => { v = ((v % (2 * m)) + 2 * m) % (2 * m); return Math.round(v < m ? v : 2 * m - v); };
let runs = 0, ticks = 0, moves = 0, peak = 0, reflex = 1; const caught = {}, soft = {}, people = new Set();
for (const f of readdirSync(dir).sort().filter((_, k) => k % sn === si)) {
  const b = readFileSync(`${dir}/${f}`), T = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = T.length / 2; people.add(f.split('-').pop());
  for (let o = 0; o + 1200 < n; ) {
    const m = [runs * 7 + 1, f.length * 99 + runs], s = new PlainStore(), z = lcg(runs * 7919 + si * 31 + 5), E = [], ent = (j) => (E[j] ??= (z() * 4294967296) | 0), sim = new Sim(s, ent), B = new Behavior(ghostSeed(m)); let v = null, fire = 0;
    for (let i = 0; i < 5400 && o < n && !s.get(S.OVER); i++, o++) { if (z() < 0.03) fire ^= 1; const q = (i / 50) | 0, inp = pack((q % 3) - 1, ((q >> 1) % 3) - 1, tri(640 + T[o * 2] - T[0], 1279), tri(384 + T[o * 2 + 1] - T[1], 767), fire); B.observe(s, inp, i % CHUNK ? undefined : ent(i / CHUNK)); sim.step(inp); ticks++; if (i % 30 === 0 && !v) v = B.verdict(); }
    v ||= B.verdict(); if (v) caught[v] = (caught[v] || 0) + 1; const u = B.soft(); if (u) soft[u] = (soft[u] || 0) + 1; runs++; moves += B.moves.n; peak = Math.max(peak, B.moves.peak); reflex = Math.max(reflex, B.reflex.peak);
  }
}
console.log(JSON.stringify({ shard, files: people.size, runs, hours: +(ticks / 216000).toFixed(1), moves, caught, soft, shapePeak: +peak.toFixed(1), reflexPeak: +reflex.toFixed(1) }));
