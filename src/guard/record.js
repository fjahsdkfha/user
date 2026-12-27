import { PlainStore, CHUNK, stateHash, summary, validInput } from '../sim/core.js';
import { Sim, ghostSeed } from '../sim/epoch.js';
import { Behavior } from './behavior.js';
import { MAX_MS } from './reflex.js';
import { mac, macEq } from './mac.js';
// 저장 파일에는 "점수"가 아니라 "시드 + 입력 로그"가 들어간다. 점수는 불러올 때 다시 플레이해서 계산한다.
export class RunLog {
  constructor(seed) { this.seed = seed; this.rle = []; this.ticks = 0; this.ent = []; this.slow = []; }
  push(input) { const r = this.rle; if (r.length && r[r.length - 2] === input) r[r.length - 1]++; else r.push(input, 1); this.ticks++; }
}
const words = (r) => [r.v, ...r.seed, r.ticks, r.hash, r.ent.length, ...r.ent, r.slow.length, ...r.slow, ...r.rle];
export function seal(key, log, hash) {
  const r = { v: 2, seed: log.seed, ticks: log.ticks, hash, rle: log.rle, ent: log.ent, slow: log.slow }; r.sig = mac(key, words(r)); return r;
}
/** lazy=false 는 대조군(bare) 기록용 */
export function replay(r, { untilTick = Infinity, onTick, lazy = true, judge } = {}) {
  const s = new PlainStore(), sim = new Sim(s, (j) => r.ent[j], lazy), b = new Behavior(ghostSeed(r.seed), judge), slow = new Set(r.slow);
  for (let i = 0; i < r.rle.length; i += 2) for (let n = r.rle[i + 1]; n > 0; n--) {
    if (s.a[0] >= untilTick) return { s, b };
    const t = s.a[0]; if (t % CHUNK === 0) b.reflex.wall(slow.has(t / CHUNK - 1) ? MAX_MS + 1 : 0);
    b.observe(s, r.rle[i], r.ent[t / CHUNK]); sim.step(r.rle[i]); onTick?.(s);
  }
  return { s, b };
}
/** 행동 판정과 그 근거 수치. 사람이 직접 플레이한 기록으로 오탐을 재는 데 쓴다 */
export const evidence = (b) => ({ verdict: b.verdict(), soft: b.soft(), moves: b.moves.n, shape: +b.moves.sum.toFixed(1), shapePeak: +b.moves.peak.toFixed(1), reflex: +Math.log10(Math.max(1, b.reflex.peak)).toFixed(2), ...b.c });
/** 정상 기록이면 요약을, 아니면 { bad } 를 돌려준다. */
export function verify(key, r, test = false) {
  try {
    if (r.v !== 2 || !Array.isArray(r.ent) || !Array.isArray(r.slow) || r.ent.length !== Math.ceil(r.ticks / CHUNK) || !Array.isArray(r.seed) || r.seed.length !== 2 || !Array.isArray(r.rle) || r.rle.length % 2 || r.ticks > 60 * 60 * 60) return { bad: 'format' };
    let t = 0;
    for (let i = 0; i < r.rle.length; i += 2) { if (!validInput(r.rle[i]) || !(r.rle[i + 1] > 0)) return { bad: 'format' }; t += r.rle[i + 1]; }
    if (t !== r.ticks) return { bad: 'format' };
    if (!macEq(mac(key, words(r)), r.sig)) return { bad: 'signature' };
    if (r.slow.length > 5 + 0.3 * r.ent.length) return { bad: 'too-laggy', soft: '렉이 심해' }; // 렉 표시를 남발해 반사신경 검사를 피하는 기록
    const { s, b } = replay(r);
    if (stateHash(s) !== r.hash) return { bad: 'replay' };
    if (test) return { ...summary(s), judge: evidence(b) }; // 사람 시험판: 벌하지 않고 판정만 알려 준다
    const v = b.verdict(); if (v) return { bad: v };
    const u = b.soft(); if (u) return { bad: 'unverified', soft: u };
    return summary(s);
  } catch { return { bad: 'format' }; }
}
