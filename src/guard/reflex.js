// 반사신경 검사: 사람 데이터 없이도 오탐률을 수학으로 보장하는 봇 탐지.
//
// 적은 0.2초마다 새로 뽑은 난수로 방향을 튼다(축마다 정확히 반반). 사람은 눈으로 보고 손이 움직이기까지
// 0.1초보다 오래 걸리므로, 방향이 바뀐 뒤 0.1초 동안의 커서 이동은 그 난수와 무관하다. 즉 "맞는 쪽으로 움직일
// 확률"은 어떤 사람이든, 어떤 버릇이 있든 정확히 1/2 이다. 화면이나 메모리를 읽어 바로 따라가는 봇만 이 확률이 1/2 을 넘는다.
//
// 판정은 공정한 동전에 돈을 거는 것과 같다. 공정한 동전이면 재산이 한 번이라도 100만 배가 될 확률은
// 100만분의 1 이하다(빌 부등식). 그래서 문턱 1e6 은 "한 판의 오탐 확률 ≤ 1/1,000,000" 과 같은 말이다.
import { E0, EN, ES, FP, S, CHUNK, curX, curY, dodge, turns } from '../sim/core.js';
export const LIMIT = 1e6, MAX_MS = 112;
// 거는 비율. 이동 거리만 보고 정하므로(방향은 안 봄) 공정성이 깨지지 않는다
const stake = (d) => (d < 1.2 ? 0 : d < 2.5 ? 0.35 : d < 14 ? 0.75 : d < 22 ? 0.4 : 0);
export class Reflex {
  constructor() { this._pend = null; this._ms = 0; this._w = []; this._n = 0; this.events = 0; this.right = 0; this.wrong = 0; this.peak = 1; }
  /** 직전 구간이 실제로 걸린 시간. 렉으로 늘어졌다면 사람도 반응할 수 있으므로 그 구간은 버린다 */
  wall(ms) { this._ms = ms; }
  /** 매 틱, step() 직전에 부른다. ent: 이번 틱이 구간 시작이면 그 구간의 난수 */
  observe(s, input, ent) {
    const t = s.get(S.TICK); if (t % CHUNK) return;
    const x = curX(input), y = curY(input), p = this._pend; this._pend = null;
    if (p && this._ms <= MAX_MS) { this.events++; this._bet(x - p.x, p.sx); this._bet(y - p.y, p.sy); if (this.events % 60 === 0) this._w.push(0); }
    // 난수를 보기 전에 정해지는 정보(현재 위치)만으로 "따라가는 중인 적"을 고른다
    let best = -1, bd = 45 * 45;
    for (let e = 0; e < EN; e++) { const b = E0 + e * ES; if (!turns(t / CHUNK, e) || s.get(b + 2) <= 0 || !s.get(b)) continue; const d = (s.get(b) / FP - x) ** 2 + (s.get(b + 1) / FP - y) ** 2; if (d < bd) { bd = d; best = e; } }
    if (best >= 0) { const d = dodge(ent, best); this._pend = { x, y, sx: d[0], sy: d[1] }; }
  }
  _bet(d, sign) {
    const k = stake(Math.abs(d)); if (!k) return; const ok = d * sign > 0; if (ok) this.right++; else this.wrong++;
    if (!this._w.length) this._w.push(0);
    // 도중에 봇을 켜는 경우를 위해 60번마다 새 판돈으로도 시작한다. 가중치 합이 1 이라 보장은 그대로다
    let sum = 0; for (let j = 0; j < this._w.length; j++) { this._w[j] += Math.log(1 + (ok ? k : -k)); sum += Math.exp(this._w[j]) / ((j + 1) * (j + 2)); }
    const e = sum + 1 / (this._w.length + 1); if (e > this.peak) this.peak = e;
  }
  get bot() { return this.peak >= LIMIT; }
}
