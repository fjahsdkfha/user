// 실제 사람 마우스 기록으로 오탐 측정: BALABIT=<경로> node tests/human-fp.mjs <user> [training_files|test_files] [i/n]
// 커서와 클릭을 그대로 게임에 넣고 90초 판 단위로 모든 탐지기를 돌린다.
import { PlainStore, S, CHUNK, pack } from '../src/sim/core.js';
import { Sim, ghostSeed } from '../src/sim/epoch.js';
import { Behavior } from '../src/guard/behavior.js';
import { sessions } from './human-data.mjs';
import { lcg } from './players.mjs';
const [, , user, dir = 'training_files', shard = '0/1'] = process.argv, [si, sn] = shard.split('/').map(Number);
let runs = 0, moves = 0, ticks = 0, k = 0, shape = 0, reflex = 1; const caught = {}, soft = {};
for (const { ticks: T } of sessions(user, dir)) {
  if (k++ % sn !== si) continue;
  for (let o = 0; o + 1200 < T.length; ) {
    const m = [runs * 7 + 1, user.length * 99 + runs], s = new PlainStore(), z = lcg(runs * 7919 + user.charCodeAt(4) * 31 + k), E = [], ent = (j) => (E[j] ??= (z() * 4294967296) | 0), sim = new Sim(s, ent), b = new Behavior(ghostSeed(m)); let v = null;
    for (let i = 0; i < 5400 && o < T.length && !s.get(S.OVER); i++, o++) { const [x, y, f] = T[o], q = (i / 50) | 0, inp = pack((q % 3) - 1, ((q >> 1) % 3) - 1, x, y, f); b.observe(s, inp, i % CHUNK ? undefined : ent(i / CHUNK)); sim.step(inp); ticks++; if (i % 30 === 0 && !v) v = b.verdict(); }
    v ||= b.verdict(); if (v) caught[v] = (caught[v] || 0) + 1; const u = !v && b.soft(); if (u) soft[u] = (soft[u] || 0) + 1; runs++; moves += b.motion.moves; shape = Math.max(shape, b.moves.peak); reflex = Math.max(reflex, b.reflex.peak);
  }
}
console.log(JSON.stringify({ user, dir, shard, runs, hours: +(ticks / 216000).toFixed(1), moves, caught, soft, shapePeak: +shape.toFixed(1), reflexPeak: +reflex.toFixed(1) }));
