// 손동작 지문: 한 번의 이동을 "시간에 따른 위치" 로 보고, 크기와 방향을 없앤 뒤 12점으로 줄인다.
// 같은 녹화를 돌리고 늘여서 다시 쓰면 지문이 거의 같다. 사람은 똑같은 손동작을 두 번 하지 못한다. (서버 전용)
export const PTS = 12;
export class Traces {
  constructor(on) { this._on = on; this._p = null; this._s = null; this._idle = 9; }
  push(x, y) {
    const p = this._p; this._p = [x, y]; if (!p) return;
    if (x === p[0] && y === p[1]) { if (this._s && ++this._idle > 5) this._end(); else this._s?.push(p); return; }
    if (!this._s) this._s = [p]; this._idle = 0; this._s.push([x, y]); if (this._s.length > 60) this._end();
  }
  _end() {
    const s = this._s.slice(0, this._s.length - this._idle); this._s = null; this._idle = 9; const n = s.length - 1; if (n < 10) return;
    let live = 0; for (let i = 1; i <= n; i++) if (s[i][0] !== s[i - 1][0] || s[i][1] !== s[i - 1][1]) live++; if (live < 0.6 * n) return; // 드문드문 튀는 신호(원격 접속)는 누구 것이든 비슷해서 지문이 되지 못한다
    const [x0, y0] = s[0], X = s[n][0] - x0, Y = s[n][1] - y0, L = X * X + Y * Y; if (L < 3600) return; const f = [n];
    for (let k = 1; k < PTS; k++) { const u = (k / PTS) * n, i = u | 0, w = u - i, a = s[i][0] + (s[Math.min(n, i + 1)][0] - s[i][0]) * w - x0, b = s[i][1] + (s[Math.min(n, i + 1)][1] - s[i][1]) * w - y0; f.push((a * X + b * Y) / L, (b * X - a * Y) / L); }
    this._on(f);
  }
}
