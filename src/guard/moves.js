// 커서 열을 "한 번의 조준 이동" 단위로 자르고 모양을 숫자로 바꾼다.
// 30Hz(2틱마다)로 보기 때문에 게임 기록(60Hz)과 실제 게이머 기록(32Hz)을 같은 잣대로 잴 수 있다.
import PUBLIC from './moves-model.js'; // 서버는 공개되지 않은 다른 모델을 넘겨 쓴다 (server/judge.js)
export const NF = 22;
export class Moves {
  constructor(onMove) { this._on = onMove; this._p = null; this._s = null; this._idle = 9; }
  /** 30Hz 로 부른다 */
  push(x, y) {
    if (!this._p) { this._p = [x, y]; return; }
    const dx = x - this._p[0], dy = y - this._p[1], d = Math.sqrt(dx * dx + dy * dy); this._p = [x, y];
    if (d < 2) { this._idle++; if (this._s) { if (this._idle >= 3) this._end(); else this._s.push([dx, dy, d]); } return; }
    if (!this._s) this._s = []; this._idle = 0; this._s.push([dx, dy, d]); if (this._s.length > 45) this._end();
  }
  _end() { const s = this._s; this._s = null; while (s.length && s[s.length - 1][2] < 2) s.pop(); const f = features(s); if (f) this._on(f); }
}
/** 이동 하나 → 크기·방향과 무관한 특징 22개. 짧거나 작은 이동은 null */
export function features(s) {
  const n = s.length; if (n < 3) return null; let path = 0, cx = 0, cy = 0, mx = 0, im = 0;
  s.forEach(([dx, dy, d], i) => { path += d; cx += dx; cy += dy; if (d > mx) { mx = d; im = i; } }); if (path < 50) return null;
  const chord = Math.sqrt(cx * cx + cy * cy), f = [];
  // 진행률 곡선을 9점으로 요약 (0.1 ~ 0.9)
  const cum = [0]; for (const q of s) cum.push(cum[cum.length - 1] + q[2] / path);
  for (let k = 1; k <= 9; k++) { const u = (k / 10) * n, i = Math.min(n - 1, u | 0); f.push(cum[i] + (cum[i + 1] - cum[i]) * (u - i)); }
  // 최소저크·지수감쇠 곡선과의 차이
  let ej = 0, ee = 0; for (let k = 1; k <= 9; k++) { const u = k / 10, m = u * u * u * (10 - 15 * u + 6 * u * u), e = (1 - Math.exp(-4 * u)) / (1 - Math.exp(-4)); ej += (f[k - 1] - m) ** 2; ee += (f[k - 1] - e) ** 2; }
  f.push(Math.sqrt(ej), Math.sqrt(ee));
  let peaks = 0, down = 0, jerk = 0, turn = 0, back = 0; // 속도 봉우리 수, 감소 비율, 거칠기, 방향 변화, 역행
  for (let i = 0; i < n; i++) { const a = i ? s[i - 1][2] : 0, b = s[i][2], c = i < n - 1 ? s[i + 1][2] : 0; if (b > a * 1.05 && b >= c * 1.05) peaks++; if (i && b < a) down++; jerk += Math.abs(a - 2 * b + c); if (i && a > 0 && b > 0) { const co = (s[i][0] * s[i - 1][0] + s[i][1] * s[i - 1][1]) / (a * b); turn += Math.acos(Math.max(-1, Math.min(1, co))); if (co < 0) back++; } }
  f.push(peaks, down / (n - 1), jerk / path, turn / (n - 1), back / (n - 1), chord / path, im / n, mx * n / path / 3, Math.log(n), s[0][2] / mx, s[n - 1][2] / mx); return f;
}
/** 이동 하나가 봇일 로그 승산. 작은 신경망(22→20→1) */
export function logit(f, M = PUBLIC) {
  let o = M.b2; const n = M.b1.length;
  for (let j = 0; j < n; j++) { let a = M.b1[j]; for (let i = 0; i < NF; i++) a += (Math.max(-10, Math.min(60, f[i])) - M.mu[i]) / M.sd[i] * M.w1[j * NF + i]; if (a > 0) o += a * M.w2[j]; }
  return o;
}
/** 증거를 이동마다 조금씩 쌓는다. 사람다운 이동은 크게 깎고, 봇다운 이동이 여러 번 이어져야 판정한다 (문턱 16: 신호가 심하게 끊기는 조건에서도 실제 사람 15,577판 중 2판만 넘는다). 사람 쪽 기준은 합성 모델이 아니라 실제 사람 기록뿐이다: 실제 사람은 이동마다 평균 1점 넘게 깎이고, 만들어 낸 곡선은 오른다 */
export class MoveJudge {
  constructor({ model: M = PUBLIC, limit = 16, proof = -2, onMove } = {}) { this.sum = 0; this.peak = 0; this.n = 0; this.bot = false; this._proof = proof; this._t = 0; this._m = new Moves((f) => { this.n++; this.sum += M.g * Math.max(M.lo, Math.min(M.hi, logit(f, M))); if (this.sum > this.peak) this.peak = this.sum; if (this.sum >= limit) this.bot = true; onMove?.(f); }); }
  push(x, y) { if (this._t++ & 1) return; this._m.push(x, y); }
  /** 충분히 조준했는데도 사람다운 증거가 쌓이지 않았는가. 실제 사람은 97.5% 이상이 -2 아래로 내려가고, 만들어 낸 손동작은 1~4%만 내려간다 */
  get unproven() { return this.n >= 8 && this.sum > this._proof; }
}
/** 커서가 "정지 → 한 틱에 껑충 → 정지" 로만 움직이는가. 진짜 마우스는 움직이는 동안 매 틱 신호가 온다.
 *  원격 데스크톱도 이렇게 보일 수 있으므로 무효가 아니라 "확인 불가(기록 안 함)" 로만 다룬다. */
export class Sparse {
  constructor() { this._h = [0, 0, 0, 0, 0]; this._p = null; this.lone = 0; this.dense = 0; }
  push(x, y) {
    const h = this._h, d = this._p ? Math.abs(x - this._p[0]) + Math.abs(y - this._p[1]) : 0; this._p = [x, y]; h.push(d); h.shift();
    if (h[2] >= 10) { if (h[0] + h[1] + h[3] + h[4] === 0) this.lone++; else this.dense++; }
  }
  get unsure() { return this.lone >= 15 && this.lone >= 0.7 * (this.lone + this.dense); }
}
