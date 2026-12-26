import { SIZE } from '../sim/core.js';
// 메모리 스캐너 대응: 값은 매 틱 바뀌는 마스크로 가려지고, 직접 고치면 검사합이 깨진다.
export class SealedStore {
  constructor(entropy, onTrip) {
    this._a = new Int32Array(SIZE); this._k = new Int32Array(SIZE); this._c = new Int32Array(SIZE);
    this._p = entropy | 1; this._salt = Math.imul(entropy, 0x9e3779b1) | 0; this._trip = onTrip; this._open = 1;
    for (let i = 0; i < SIZE; i++) this.set(i, 0);
  }
  _next() { let x = this._p; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (this._p = x); }
  _sum(v, k, i) {
    let h = Math.imul(v ^ this._salt, 0x85ebca6b) ^ Math.imul(k + i, 0xc2b2ae35);
    h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f); return (h ^ (h >>> 13)) | 0;
  }
  /** f 를 실행하는 동안에만 읽을 수 있다. 우리 코드 밖(디버거·콘솔)에서 get 을 부르면 걸린다. */
  use(f) { const o = this._open; this._open = 1; try { return f(); } finally { this._open = o; } }
  close() { this._open = 0; }
  get(i) {
    if (!this._open) { this._trip('foreign-access'); return 0; }
    const k = this._k[i], v = this._a[i] ^ k;
    if (this._sum(v, k, i) !== this._c[i]) this._trip('memory-tamper');
    return v;
  }
  set(i, v) {
    v |= 0; const k = this._next();
    this._k[i] = k; this._a[i] = v ^ k; this._c[i] = this._sum(v, k, i);
  }
  reseal() { for (let i = 0; i < SIZE; i++) this.set(i, this.get(i)); }
}
