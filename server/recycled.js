// 재사용된 손동작 찾기. 지금까지 모든 판에서 나온 손동작 지문을 모아 두고, 새 판의 손동작이 예전 것과 같은지 본다.
// 녹화한 사람 손을 재생하는 봇은 한 판만 보면 사람과 구별할 수 없지만, 같은 녹화를 두 번 쓰면 여기서 드러난다.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { PTS, Traces } from '../src/guard/trace.js';
import { curX, curY, isTouch } from '../src/sim/core.js';
export const D = 1 + (PTS - 1) * 2, EPS = 0.03 ** 2, SPAN = 2;
export class Recycled {
  /** cap: 비교할 최근 지문 수. 너무 많으면 서로 다른 사람의 손동작이 우연히 닮는 일이 잦아진다 */
  constructor(file = null, cap = 2e5) { this._f = file; this._cap = cap; this._b = new Map(); this.n = 0; if (file && existsSync(file)) { const b = readFileSync(file), a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length - (b.length % (D * 4)))); for (let i = Math.max(0, a.length / D - cap) * D; i < a.length; i += D) this._put(a.subarray(i, i + D)); } }
  _put(f) { let q = this._b.get(f[0]); if (!q) this._b.set(f[0], (q = { a: new Float32Array(D * 64), n: 0 })); if (q.n * D === q.a.length) { const a = new Float32Array(q.a.length * 2); a.set(q.a); q.a = a; } q.a.set(f, q.n++ * D); this.n++; if (this.n >= this._cap * 2) { this.n = 0; for (const b of this._b.values()) { const k = b.n >> 1; b.a.copyWithin(0, k * D, b.n * D); b.n -= k; this.n += b.n; } } }
  /** 0.03 안에 드는 지문이 있는가. 길이(틱 수)가 비슷한 것끼리만 비교한다 */
  has(f, need = 1) {
    for (let n = f[0] - SPAN; n <= f[0] + SPAN; n++) { const q = this._b.get(n); if (!q) continue; const a = q.a; for (let i = 0, e = q.n * D; i < e; i += D) { let d = 0; for (let k = 1; k < D && d < EPS; k++) { const v = a[i + k] - f[k]; d += v * v; } if (d < EPS && --need <= 0) return true; } }
    return false;
  }
  static of(rle) { const out = [], t = new Traces((f) => out.push(Float32Array.from(f))); for (let i = 0; i < rle.length; i += 2) for (let k = rle[i + 1]; k > 0; k--) if (!isTouch(rle[i])) t.push(curX(rle[i]), curY(rle[i])); return out; }
  /** 한 판의 손동작을 예전 것, 그리고 같은 판의 앞부분과 비교한 뒤 모아 둔다 */
  judge(rle) {
    const F = Recycled.of(rle); let hit = 0; for (const f of F) { if (this.has(f)) hit++; this._put(f); }
    if (this._f && F.length) appendFileSync(this._f, Buffer.concat(F.map((f) => Buffer.from(f.buffer, f.byteOffset, f.byteLength))));
    return { n: F.length, hit, bad: Recycled.bad(hit, F.length) };
  }
  static bad(hit, n) { return hit >= 4 && hit >= 0.25 * n; } // 실제 사람 3,236판에서 한 판의 최대 일치는 2개
}
