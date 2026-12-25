// 서로 다른 실행 환경의 시계를 비교한다. 지연은 항상 +방향 잡음이라 창(window)별 최솟값만 쓰면
// 렉이 걸려도 흔들리지 않고, 시계 "속도"가 다르면 최솟값이 꾸준히 이동한다.
export class DriftMeter {
  constructor(windowMs = 2000, tol = 0.06, strikes = 2) { this._w = windowMs; this._tol = tol; this._need = strikes; this._t0 = null; this._min = Infinity; this._prev = null; this._s = 0; this.rate = 0; }
  /** @returns {boolean} 시계 속도 불일치 확정 여부 */
  add(localNow, remoteStamp) {
    const off = localNow - remoteStamp;
    if (this._t0 === null) this._t0 = localNow;
    if (localNow - this._t0 >= this._w) {
      if (this._prev !== null) {
        this.rate = (this._min - this._prev) / (localNow - this._t0);
        const sign = Math.abs(this.rate) > this._tol ? Math.sign(this.rate) : 0;
        this._s = sign && sign === Math.sign(this._s || sign) ? this._s + sign : sign;
      }
      this._prev = this._min; this._min = Infinity; this._t0 = localNow;
    }
    if (off < this._min) this._min = off;
    return Math.abs(this._s) >= this._need;
  }
}
// 메트로놈: 아무 일도 하지 않는 전용 워커에서 setTimeout(400) 의 실제 길이를 잰다.
// 치트엔진식 스피드핵은 "시계 읽기"만 가속하므로 400ms 대기가 항상 1200ms 로 보인다.
// 바쁜 워커에서는 다른 타이머가 스레드를 자주 깨워 이 현상이 가려지기 때문에 따로 둔다.
export const METRONOME = 'let t=performance.now();const f=()=>{const n=performance.now();postMessage(n-t);t=performance.now();setTimeout(f,400)};setTimeout(f,400)';
export class TimerProbe {
  constructor(onBad) { this._bad = onBad; this._r = []; this._s = 0; }
  add(ms) {
    this._r.push(ms / 400); if (this._r.length < 6) return;
    const r = this._r.sort((a, b) => a - b); this._r = [];
    this._s = r[2] > 1.08 || r[3] < 0.93 ? this._s + 1 : 0;
    if (this._s >= 2) this._bad('timer-vs-clock');
  }
}
