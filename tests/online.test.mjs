import test from 'node:test'; import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Run, GRACE } from '../server/run.js'; import { Store } from '../server/store.js'; import { Recycled } from '../server/recycled.js'; import { signRelease, checkRelease } from '../server/release.js'; import { loadJudge } from '../server/judge.js';
import { buildOnline, buildAll } from '../tools/build.mjs'; import { PlainStore, stateHash, IDLE, CHUNK, S, pack } from '../src/sim/core.js'; import { Sim } from '../src/sim/epoch.js'; import { replay } from '../src/guard/record.js'; import { mac } from '../src/guard/mac.js'; import model from '../src/guard/moves-model.js';
const tmp = () => mkdtempSync(tmpdir() + '/t-'), root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
/** 가짜 시계로 한 판. each(j, words) 가 보낼 내용을 바꿀 수 있다 */
function game(n, { each = (w) => w, input = () => IDLE, late = 0 } = {}) {
  let now = 1000, x = 7; const key = [1, 2], run = new Run({ id: 'a', seed: [3, 4], key, now, rand: () => (x = (Math.imul(x, 1103515245) + 12345) | 0) }), s = new PlainStore(), E = [], sim = new Sim(s, (j) => E[j]);
  for (let j = 0; j < n && !run.done; j++) { for (const [, v] of run.release(now)) E.push(v); const a = Array.from({ length: CHUNK }, (_, i) => { const q = input(j * CHUNK + i); sim.step(q); return q; }), w = [j, CHUNK, 0, stateHash(s), ...a]; now += 100 + late; run.chunk(Int32Array.from(each([...w, ...mac(key, w)], j, key, w)), now); }
  return { run, end: run.finish(null), now };
}
test('정상 진행은 인정되고, 저장된 기록을 다시 돌리면 같은 점수가 나온다', () => { const { end } = game(50); assert.equal(end.status, 'accepted'); assert.equal(end.sum.tick, 300); const { s } = replay(end.record); assert.equal(stateHash(s), end.record.hash); });
test('서명·순서·상태·입력이 틀리면 거부한다', () => {
  const sign = (key, w) => [...w, ...mac(key, w)];
  assert.equal(game(5, { each: (w, j) => (j === 2 ? w.with(4, 1) : w) }).end.reason, 'signature');
  assert.equal(game(5, { each: (w, j, k, b) => (j === 2 ? sign(k, b.with(0, 1)) : w) }).end.reason, 'order');
  assert.equal(game(5, { each: (w, j, k, b) => (j === 2 ? sign(k, b.with(3, 99)) : w) }).end.reason, 'state');
  assert.equal(game(5, { each: (w, j, k, b) => (j === 2 ? sign(k, b.with(4, 1 << 28)) : w) }).end.reason, 'input');
  assert.equal(game(5, { each: (w, j) => (j === 2 ? w.slice(0, 7) : w) }).end.reason, 'format');
});
test('난수가 공개되기 전의 입력은 받지 않고, 너무 늦은 입력도 받지 않는다', () => {
  let r = new Run({ id: 'a', seed: [1, 2], key: [1, 2], now: 0, rand: () => 1 }); r.release(0); const w = [0, 6, 0, 0, ...Array(6).fill(IDLE)]; r.next = 1; w[0] = 1; r.chunk(Int32Array.from([...w, ...mac([1, 2], w)]), 10); assert.equal(r.done.reason, 'early');
  r = new Run({ id: 'a', seed: [1, 2], key: [1, 2], now: 0, rand: () => 1 }); assert.equal(r.release(350).length, 4); r.release(GRACE + 101); assert.equal(r.done.reason, 'late'); assert.equal(r.done.status, 'unverified');
  assert.equal(game(60, { late: 100 }).end.reason, 'late');
});
test('기록 파일은 고치거나 지우거나 자르면 열리지 않는다', () => {
  const f = tmp() + '/r.jsonl', add = (st, id, score) => st.add({ t: 'run', id, player: 'pppp' + id, status: 'accepted', sum: { score, gold: 1 } }), k = 'x'.repeat(32); let st = new Store(f, k); add(st, 'a', 10); add(st, 'b', 30); add(st, 'c', 20); st.add({ t: 'revoke', id: 'b' });
  assert.deepEqual(new Store(f, k).board().mouse.map((e) => e.best), [20, 10]); const t = readFileSync(f, 'utf8'), L = t.split('\n');
  for (const x of [t.replace('30', '99'), [L[0], ...L.slice(2)].join('\n'), L.slice(0, 2).join('\n') + '\n', '']) { writeFileSync(f, x); assert.throws(() => new Store(f, k)); } writeFileSync(f, t); assert.throws(() => new Store(f, 'y'.repeat(32)));
});
test('서명 뒤에 파일이 바뀌거나 늘거나 줄면 서버가 켜지지 않는다', () => {
  const d = tmp(), key = d + '/k/sign.key', pub = d + '/k/sign.pub'; for (const p of ['server', 'src']) cpSync(path.join(root, p), d + '/' + p, { recursive: true }); mkdirSync(d + '/dist/online', { recursive: true }); writeFileSync(d + '/dist/online/b-1.json', '{}'); writeFileSync(d + '/package.json', '{}'); writeFileSync(d + '/package-lock.json', '{}'); signRelease(d, key); assert.ok(checkRelease(d, pub));
  const p = d + '/server/run.js', old = readFileSync(p); writeFileSync(p, old + '\n//'); assert.throws(() => checkRelease(d, pub), /바뀐 파일/); writeFileSync(p, old); writeFileSync(d + '/server/evil.js', ''); assert.throws(() => checkRelease(d, pub)); rmSync(d + '/server/evil.js'); checkRelease(d, pub); rmSync(d + '/src/sim/map.js'); assert.throws(() => checkRelease(d, pub)); cpSync(path.join(root, 'src/sim/map.js'), d + '/src/sim/map.js');
  signRelease(d, d + '/other/sign.key'); assert.throws(() => checkRelease(d, pub), /서명/); // 다른 키로 다시 서명
});
test('온라인 클라이언트에는 판정 규칙이 들어 있지 않다', async () => {
  const d = tmp(), marks = ['aim-snap', 'triggerbot', 'move-shape', 'decoy-ghost', String(model.w1[0]).replace('0.', '.'), String(model.w1[33]).replace('0.', '.')], [b] = await buildOnline(1, { hard: false, out: d + '/o' }); await buildAll(d);
  const off = readFileSync(d + '/guarded.html', 'utf8'); for (const m of marks) { assert.ok(off.includes(m), '대조군: 오프라인판에는 있어야 한다 ' + m); assert.ok(!b.html.includes(m), m); } assert.ok(!/sourceMappingURL/.test(b.html));
});
test('같은 손동작을 돌리고 늘여 다시 쓰면 찾아낸다', () => {
  let z = 5; const r = () => ((z = (Math.imul(z, 1664525) + 1013904223) | 0) >>> 0) / 2 ** 32, hand = () => { const o = []; let x = 0, y = 0, v = 0, w = 0; for (let i = 0; i < 24; i++) { v = v * 0.8 + r() * 6; w = w * 0.8 + (r() - 0.5) * 5; x += v; y += w; o.push([x, y]); } return o; };
  const run = (H, k, a) => { const rle = []; let cx = 300, cy = 300; H.forEach((h, i) => { const q = i % 2 ? -k : k, at = ([x, y]) => [cx + (x * Math.cos(a) - y * Math.sin(a)) * q, cy + (x * Math.sin(a) + y * Math.cos(a)) * q]; for (const v of h) { const [x, y] = at(v); rle.push(pack(0, 0, Math.round(x), Math.round(y), 0), 1); } [cx, cy] = at(h.at(-1)); rle.push(rle.at(-2), 12); }); return rle; };
  const A = Array.from({ length: 12 }, hand), B = Array.from({ length: 12 }, hand), R = new Recycled(); assert.equal(R.judge(run(A, 1, 0)).bad, false); assert.equal(R.judge(run(B, 1, 0.1)).bad, false); assert.equal(R.judge(run(A, 1.2, 0.5)).bad, true);
});
test('판정기 파일이 없으면 공개판을, 망가졌으면 오류를 낸다', () => { const d = tmp(); assert.equal(loadJudge(d + '/x').secret, false); writeFileSync(d + '/j', '{"limit":1}'); assert.throws(() => loadJudge(d + '/j')); });
void S;
