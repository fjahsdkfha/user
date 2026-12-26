// 난수를 구간(epoch)마다 새 비밀값으로 갈아 끼운다. 지난 구간의 비밀만 늦게 공개하면
// "과거 검증"은 가능하지만 그 정보로 현재 적 위치를 계산할 수는 없다.
import { S, IDLE, init, step } from './core.js';
import { mac } from '../guard/mac.js';
export const EPOCH = 150, REVEAL_LAG = 2;
export const secretOf = (master, k) => mac(master, [k, 0x5eed])[0] | 1;
export const ghostSeed = (master) => mac(master, [-1, 0x6057])[0];
export class Sim {
  constructor(store, secret) { this.s = store; this._sec = secret; init(store, secret(0)); }
  step(input) {
    const t = this.s.get(S.TICK);
    if (t && t % EPOCH === 0) this.s.set(S.RNG, this._sec(t / EPOCH));
    step(this.s, input);
  }
}
/** 메인→워커 메시지를 틱 입력으로 바꾸는 공용 규칙. 감사자가 같은 규칙으로 재계산한다. */
export const newHand = () => ({ w: IDLE });
export function applyMsg(h, type, p) {
  if (type === 0) h.w = p; else if (type === 2) h.w = (h.w & ~31) | (IDLE & 31);
}
