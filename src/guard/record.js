import { PlainStore, stateHash, summary, validInput } from '../sim/core.js';
import { Sim, secretOf, ghostSeed } from '../sim/epoch.js';
import { Behavior } from './behavior.js';
import { mac, macEq } from './mac.js';
// 저장 파일에는 "점수"가 아니라 "시드 + 입력 로그"가 들어간다. 점수는 불러올 때 다시 플레이해서 계산한다.
export class RunLog {
  constructor(seed) { this.seed = seed; this.rle = []; this.ticks = 0; }
  push(input) { const r = this.rle; if (r.length && r[r.length - 2] === input) r[r.length - 1]++; else r.push(input, 1); this.ticks++; }
}
const words = (r) => [r.v, ...r.seed, r.ticks, r.hash, ...r.rle];
export function seal(key, log, hash) {
  const r = { v: 1, seed: log.seed, ticks: log.ticks, hash, rle: log.rle }; r.sig = mac(key, words(r)); return r;
}
export function replay(r, { untilTick = Infinity, onTick } = {}) {
  const s = new PlainStore(), sim = new Sim(s, (k) => secretOf(r.seed, k)), b = new Behavior(ghostSeed(r.seed));
  for (let i = 0; i < r.rle.length; i += 2) for (let n = r.rle[i + 1]; n > 0; n--) {
    if (s.a[0] >= untilTick) return { s, b };
    b.observe(s, r.rle[i]); sim.step(r.rle[i]); onTick?.(s);
  }
  return { s, b };
}
/** 정상 기록이면 요약을, 아니면 { bad } 를 돌려준다. */
export function verify(key, r) {
  try {
    if (r.v !== 1 || !Array.isArray(r.seed) || r.seed.length !== 2 || !Array.isArray(r.rle) || r.rle.length % 2 || r.ticks > 60 * 60 * 60) return { bad: 'format' };
    let t = 0;
    for (let i = 0; i < r.rle.length; i += 2) { if (!validInput(r.rle[i]) || !(r.rle[i + 1] > 0)) return { bad: 'format' }; t += r.rle[i + 1]; }
    if (t !== r.ticks) return { bad: 'format' };
    if (!macEq(mac(key, words(r)), r.sig)) return { bad: 'signature' };
    const { s, b } = replay(r);
    if (stateHash(s) !== r.hash) return { bad: 'replay' };
    const v = b.verdict(); if (v) return { bad: v };
    return summary(s);
  } catch { return { bad: 'format' }; }
}
