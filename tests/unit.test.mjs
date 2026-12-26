import test from 'node:test';
import assert from 'node:assert/strict';
import { PlainStore, S, stateHash, summary } from '../src/sim/core.js';
import { Sim, EPOCH, CHUNK, newHand, applyMsg } from '../src/sim/epoch.js';
import { SealedStore } from '../src/guard/store.js';
import { seal, verify } from '../src/guard/record.js';
import { Auditor } from '../src/guard/audit.js';
import { DriftMeter, TimerProbe } from '../src/guard/clock.js';
import { play, human, masher, aimbot, lcg } from './players.mjs';
const KEY = [1, 2], sec = (j) => Math.imul(j + 77, 0x9e3779b1) ^ 0x2545f491;

test('봉인 저장소와 일반 저장소의 시뮬레이션 결과가 같다', () => {
  const a = new Sim(new PlainStore(), sec), b = new Sim(new SealedStore(99, assert.fail), sec), p = human(lcg(3), {});
  for (let i = 0; i < 3000; i++) { const x = p(a.s); a.step(x); b.step(x); b.s.reseal(); }
  assert.equal(stateHash(a.s), stateHash(b.s));
});
test('메모리 직접 수정은 다음 읽기에서 걸린다', () => { let r = null; const s = new SealedStore(7, (w) => (r = w)); s.set(S.HP, 100); s._a[S.HP] ^= 4; s.get(S.HP); assert.equal(r, 'memory-tamper'); });
test('기록: 정상은 통과, 점수/입력/시드/서명 변조는 거부', () => {
  const o = play(5, masher, 2400), r = seal(KEY, o.log, stateHash(o.s)); assert.equal(verify(KEY, r).score, o.s.get(S.SCORE));
  for (const f of [(x) => (x.rle[0] ^= 16), (x) => (x.ent[3] ^= 1), (x) => x.slow.push(1), (x) => (x.hash ^= 1), (x) => (x.sig[0] ^= 1), (x) => (x.rle[1] = -5), (x) => (x.seed = 3)]) { const x = structuredClone(r); f(x); assert.ok(verify(KEY, x).bad); }
  const bot = play(6, (q) => aimbot(q, {}), 5400); assert.ok(verify(KEY, seal(KEY, bot.log, stateHash(bot.s))).bad, '키를 알아도 완벽한 봇 기록은 거부');
});
function audited(cheat) {
  const a = new Auditor(), sim = new Sim(new PlainStore(), sec), h = newHand(); let seq = 0, eps = []; a.begin(0);
  for (let t = 0; t < EPOCH * 6 && !a.bad; t++) {
    if (t % 7 === 0) { const p = 1 + ((t >> 6) % 2) | (1 << 2) | ((400 + t) << 5) | (300 << 16); a.sent(++seq, 0, p); applyMsg(h, 0, p); }
    if (t % EPOCH === 0) eps.push({ inputs: [], seqs: [] });
    const e = eps.at(-1), x = cheat === 'aim' && t > 200 ? h.w ^ (9 << 5) : h.w; e.inputs.push(x); e.seqs.push(seq); sim.step(x);
    if (cheat === 'hp' && t === 200) sim.s.set(S.HP, 9999); const n = t + 1;
    if (n % 3 === 0) a.hud(summary(sim.s)); if (n % EPOCH === 0 && n / EPOCH >= 2 && cheat !== 'silent') a.reveal({ k: n / EPOCH - 2, ents: Array.from({ length: EPOCH / CHUNK }, (_, i) => sec((n / EPOCH - 2) * EPOCH / CHUNK + i)), ...eps[n / EPOCH - 2] });
  }
  return a.bad;
}
test('지연 감사: 정상 통과, 상태·조준 변조와 공개 거부는 적발', () => { assert.equal(audited(), null); assert.equal(audited('hp'), 'audit-state'); assert.equal(audited('aim'), 'audit-input'); assert.equal(audited('silent'), 'audit-missing'); });
test('시계 비교: 렉에는 조용하고 속도 차이는 잡는다', () => {
  const run = (rate) => { const r = lcg(4), m = new DriftMeter(); for (let t = 0; t < 20000; t += 100) if (m.add(t + 5 + (r() < 0.2 ? r() * 700 : r() * 12), t * rate)) return true; return false; };
  assert.equal(run(1), false); for (const k of [3, 1.2, 0.8, 0.4]) assert.equal(run(k), true, 'x' + k);
});
test('메트로놈: 정상 지터는 통과, 1.2배 가속은 적발', () => { const run = (k) => { let bad = false; const r = lcg(9), p = new TimerProbe(() => (bad = true)); for (let i = 0; i < 40; i++) p.add(k * (400 + r() * 16 + (r() < 0.15 ? 300 : 0))); return bad; }; assert.equal(run(1), false); assert.equal(run(1.2), true); });
