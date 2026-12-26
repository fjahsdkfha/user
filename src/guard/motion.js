// 커서 운동 분석. 사람 손은 가속했다가 감속하지만(종 모양 속도), 보간식 에임봇은 첫 걸음이 가장 크고 계속 줄어든다.
// 멈춘 틱을 빼고 "걸음" 단위로 보므로 마우스 샘플링 속도(원격 접속 등)에 좌우되지 않는다.
export class Motion {
  constructor() { this._x = -1; this._y = 0; this._idle = 99; this._s = null; this.moves = 0; this.front = 0; this.bot = false; this.log = null; this._h = []; }
  push(x, y) {
    if (this._x < 0) { this._x = x; this._y = y; return; }
    const d = Math.sqrt((x - this._x) ** 2 + (y - this._y) ** 2); this._x = x; this._y = y;
    if (d < 2.5) { if (++this._idle === 13 && this._s) this._end(); return; }
    if (this._idle >= 13) this._s = [];
    this._idle = 0; if (this._s) { this._s.push(d); if (this._s.length > 90) this._s = null; }
  }
  _end() {
    const s = this._s; this._s = null; if (s.length < 3) return;
    let path = 0; for (const d of s) path += d;
    if (path < 60) return;
    let down = 0; for (let i = 1; i < s.length; i++) if (s[i] <= s[i - 1] * 1.05) down++;
    const front = s[0] >= Math.max(...s) && s[0] > s[1] * 1.08 && down >= 0.7 * (s.length - 1) ? 1 : 0, h = this._h;
    this.moves++; this.front += front; this.log?.push(front); h.push(front); if (h.length > 12) h.shift();
    const sum = (n) => { let a = 0; for (let i = Math.max(0, h.length - n); i < h.length; i++) a += h[i]; return a; };
    // 실제 사람 10명 72시간에서 한 번도 나오지 않은 조합 (tests/human-fp.mjs)
    if (sum(8) >= 7 || sum(12) >= 9) this.bot = true;
  }
}
