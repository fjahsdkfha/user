// 난수는 0.1초마다 하나씩 "그 순간에" 뽑는다. 상태를 통째로 훔쳐봐도 0.1초 뒤는 계산할 수 없다.
import { S, IDLE, CHUNK, init, step } from './core.js';
import { mac } from '../guard/mac.js';
export { CHUNK } from './core.js';
export const EPOCH = 150, REVEAL_LAG = 2; // 메인 스레드에는 2구간(5초) 늦게 공개해 감사하게 한다
export const ghostSeed = (id) => mac(id, [-1, 0x6057])[0];
export class Sim {
  /** ent(j): 구간 j 의 난수 */
  constructor(store, ent, lazy = true) { this.s = store; this._ent = ent; this._lazy = lazy; init(store, 1, lazy); if (!lazy) { init(store, ent(0), false); } }
  step(input) {
    const t = this.s.get(S.TICK); let e = null;
    if (t % CHUNK === 0) { e = this._ent(t / CHUNK); if (t || this._lazy) this.s.set(S.RNG, e || 1); }
    step(this.s, input, this._lazy, e);
  }
}
/** 메인→워커 메시지를 틱 입력으로 바꾸는 공용 규칙. 감사자가 같은 규칙으로 재계산한다. */
export const newHand = () => ({ w: IDLE });
export function applyMsg(h, type, p) {
  if (type === 0) h.w = p; else if (type === 2) h.w = (h.w & ~31) | (IDLE & 31);
}
