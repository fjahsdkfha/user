import { S, E0, EN, ES, ENEMY_R, SIGHT, enemyVisible, los, sinA, cosA, aimOf, curX, curY, isTouch } from '../sim/core.js';
import { Motion } from './motion.js';
import { Reflex } from './reflex.js';
import { MoveJudge, Sparse } from './moves.js';
import { FP, open, COLS, TILE } from '../sim/map.js';
const TAU = 4096;
const wrap = (d) => ((d + 6144) & 4095) - 2048;
const ang = (dx, dy) => Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * TAU) & 4095;

/** 안개 속에만 그려지는 유령 적. 화면에는 보이지 않고, 그리기 API 를 훔쳐보는 핵에게만 보인다. */
export function ghosts(seed, tick, px, py) {
  const out = [], ep = (tick / 240) | 0;
  for (let j = 0; j < 4; j++) {
    let h = Math.imul(seed ^ Math.imul(ep + 1, 0x9e3779b1) ^ Math.imul(j + 7, 0x85ebca6b), 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 13;
    const t = open[(h >>> 0) % open.length], ph = (tick % 240) - 120;
    const x = ((t % COLS) + 0.5) * TILE + (h & 64 ? ph * 0.08 : 0), y = (((t / COLS) | 0) + 0.5) * TILE + (h & 64 ? 0 : ph * 0.08);
    const dx = x - px, dy = y - py;
    if (dx * dx + dy * dy > (SIGHT + 20) ** 2 || !los(px, py, x, y)) out.push([x, y]);
  }
  return out;
}
/** 허수아비: 적과 똑같은 색·모양이지만 X 표시가 있고 움직이지 않는다. 총알은 통과한다. 색만 보고 쏘는 봇은 여기에 탄을 낭비한다. */
export function dummies(seed, tick) {
  const out = [], ep = (tick / 480) | 0;
  for (let j = 0; j < 7; j++) { let h = Math.imul(seed ^ Math.imul(ep + 5, 0x85ebca6b) ^ Math.imul(j + 31, 0x9e3779b1), 0x27d4eb2f); h ^= h >>> 15; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 13; const t = open[(h >>> 0) % open.length]; out.push([((t % COLS) + 0.5) * TILE, (((t / COLS) | 0) + 0.5) * TILE, 1 + (h >>> 29) % 3]); }
  return out;
}
/** 조준점에서 (dx,dy) 까지의 수직 거리(px). 뒤쪽이면 Infinity */
const perp = (aim, dx, dy) => { const c = cosA(aim) / 16384, s = sinA(aim) / 16384; return dx * c + dy * s > 0 ? Math.abs(dx * s - dy * c) : Infinity; };

export class Behavior {
  constructor(seed, judge) {
    this._seed = seed; this._aims = new Int32Array(16); this._n = 0; this._prevFire = 0; this._inside = -99; this._lastOut = 0; this._lastMiss = -999; this._pos = []; this._hop = -99;
    this._seen = new Int32Array(EN).fill(-1); this._lost = new Int32Array(EN).fill(-999); this._pend = new Int32Array(EN); this._far = new Int32Array(EN).fill(-1);
    this.motion = new Motion(); this.reflex = new Reflex(); this.moves = new MoveJudge(judge); this.sparse = new Sparse(); this._errs = []; this._lock = 0; this._lockBear = 0; this._lastBear = -1;
    this.c = { shots: 0, onTarget: 0, snap: 0, react: 0, fastReact: 0, trig: 0, trigAll: 0, lock: 0, blind: 0, hop: 0, hopAny: 0, reach: 0, fastReach: 0 };
  }
  /** step() 직전 상태와 이번 입력을 관찰한다. */
  observe(s, input, ent) {
    this.reflex.observe(s, input, ent);
    const c = this.c, n = this._n++, aim = aimOf(s, input), fire = (input >> 4) & 1, rx = curX(input), ry = curY(input);
    if (!isTouch(input)) {
      this.motion.push(curX(input), curY(input)); this.moves.push(curX(input), curY(input)); this.sparse.push(curX(input), curY(input));
      // 멈춰 있던 커서가 2틱(33ms) 안에 60px 넘게 이동했는가. 손은 이만큼 빨리 가속하지 못한다
      const P = this._pos, k = (i) => P[(n - i + 800) % 8] || [curX(input), curY(input)], d = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]);
      P[n % 8] = [curX(input), curY(input)];
      if (n > 8 && d(k(0), k(2)) > 60 && d(k(2), k(4)) < 4 && d(k(4), k(6)) < 4) this._hop = n;
    }
    const px = s.get(S.X) / FP, py = s.get(S.Y) / FP;
    const back = (k) => this._aims[(n - k + 1600) & 15];
    let bestE = -1, bestP = Infinity, bx = 0, by = 0;
    for (let e = 0; e < EN; e++) {
      const b = E0 + e * ES, vis = enemyVisible(s, e);
      if (!vis) { if (this._seen[e] >= 0) { this._seen[e] = -1; this._lost[e] = n; } this._pend[e] = 0; continue; }
      const dx = s.get(b) / FP - px, dy = s.get(b + 1) / FP - py, p = perp(aim, dx, dy);
      const far = Math.hypot(px + dx - rx, py + dy - ry);
      if (this._seen[e] < 0) { this._far[e] = far > 60 ? n : -1; if (n - this._lost[e] > 30 && Math.abs(wrap(ang(dx, dy) - aim)) > 90) this._pend[e] = 1; this._seen[e] = n; }
      // 60px 넘게 떨어진 곳에 새로 나타난 적 위로 0.12초 안에 커서가 가는가. 눈으로 보고는 불가능하다 (펜·터치도 똑같이 검사)
      if (this._far[e] >= 0 && far < 22) { c.reach++; if (n - this._far[e] <= 7) c.fastReach++; this._far[e] = -1; }
      if (this._pend[e] && p < ENEMY_R) { const dt = n - this._seen[e]; this._pend[e] = 0; if (dt <= 60) { c.react++; if (dt <= 6) c.fastReact++; } }
      if (p < bestP) { bestP = p; bestE = e; bx = dx; by = dy; }
    }
    const on = bestP < ENEMY_R;
    if (!on) { this._lastOut = n; this._inside = -99; } else if (this._inside < 0) this._inside = n;
    // 완벽 추적: 목표 방위가 계속 변하는데 오차가 거의 0
    if (bestE >= 0 && bestP < 1.6) {
      const br = ang(bx, by); if (this._lastBear >= 0) this._lockBear += Math.abs(wrap(br - this._lastBear)); this._lastBear = br;
      if (++this._lock >= 45 && this._lockBear > 70) { c.lock++; this._lock = 0; this._lockBear = 0; }
    } else { this._lock = 0; this._lockBear = 0; this._lastBear = -1; }

    if (fire && s.get(S.COOL) === 0 && s.get(S.AMMO) > 0) {
      c.shots++; if (n - this._hop <= 4) { c.hopAny++; if (on) c.hop++; this._hop = -99; }
      if (on) {
        c.onTarget++;
        if (bx * bx + by * by > 80 * 80) { this._errs.push(bestP); if (this._errs.length > 40) this._errs.shift(); }
        const jump = Math.max(Math.abs(wrap(aim - back(3))), Math.abs(wrap(back(1) - back(4)))), calm = Math.abs(wrap(back(4) - back(9)));
        if (jump > 170 && calm < Math.max(25, jump * 0.2) && bestP < 5) c.snap++;
        if (!this._prevFire) { c.trigAll++; if (n - this._inside <= 1) c.trig++; }
      } else if (bestP > 25) {
        // 한 곳을 연타하다 우연히 미끼와 겹치는 경우를 빼려고, 조준을 새로 옮긴 사격만 센다
        const fresh = Math.abs(wrap(aim - this._lastMiss)) > 24; this._lastMiss = aim;
        let blind = ghosts(this._seed, s.get(S.TICK), px, py).some(([x, y]) => perp(aim, x - px, y - py) < 3);
        for (let e = 0; e < EN && !blind; e++) if (this._seen[e] < 0 && n - this._lost[e] > 60 && s.get(E0 + e * ES + 2) > 0 && s.get(E0 + e * ES)) blind = perp(aim, s.get(E0 + e * ES) / FP - px, s.get(E0 + e * ES + 1) / FP - py) < 3;
        if (blind && fresh) c.blind++;
      }
    }
    this._prevFire = fire; this._aims[n & 15] = aim;
  }
  /** 봇이라고 단정할 수는 없지만 사람인지 확인할 수 없는 경우. 무효로 하지 않고 기록만 하지 않는다 */
  soft() { return this.sparse.unsure ? '커서 신호가 너무 드물어(원격 접속 등)' : this.moves.unproven ? '손동작으로 사람인지 확인하지 못해' : null; }
  verdict() {
    const c = this.c; if (this.reflex.bot) return 'reflex';
    // 임계값 근거: 합성 사람 880판에서 0~2건 (tests/fp.mjs)
    if (c.snap >= 4 && c.snap >= 0.2 * c.onTarget) return 'aim-snap';
    if (c.fastReact >= 6 && c.fastReact >= 0.4 * c.react && c.onTarget >= 5) return 'aim-reaction'; // 한 발도 못 맞힌 사람이 우연히 걸린 적이 있어(실제 기록 1판) 명중을 요구한다
    if (c.fastReach >= 4 && c.fastReach >= 0.3 * c.reach) return 'aim-reach';
    if (c.trig >= 7 && c.trig >= 0.7 * c.trigAll) return 'triggerbot';
    if (this.motion.bot) return 'motion';
    if (this.moves.bot) return 'move-shape';
    // 실제 사람 10명: 멈춤→순간이동→즉시 발사는 전체 사격의 약 2% 이하
    if (c.hop >= 4 && c.hop >= 0.2 * c.onTarget) return 'aim-hop';
    if (c.lock >= 3) return 'aim-lock';
    if (c.blind >= 10 && c.blind >= 0.5 * c.shots) return 'decoy-ghost';
    if (this._errs.length >= 20) { const e = [...this._errs].sort((a, b) => a - b); if (e[e.length >> 1] < 0.6) return 'aim-precision'; }
    return null;
  }
}
