// 결정론적 시뮬레이션. 같은 (seed, 입력열) 이면 어디서 돌려도 같은 결과가 나온다.
// 입력은 "이동 방향 + 조준각 + 발사" 뿐이라 텔레포트/무적/돈 추가는 입력으로 표현할 방법이 없다.
import { TILE, COLS, FP, solid, open, isSolidPx } from './map.js';

export const TICK_HZ = 60, TICK_MS = 1000 / 60;
export const ANG = 4096;
export const S = { TICK: 0, RNG: 1, X: 2, Y: 3, HP: 4, AMMO: 5, GOLD: 6, SCORE: 7, KILLS: 8, COOL: 9, SHOTS: 10, HITS: 11, OVER: 12, AIM: 13 };
export const E0 = 16, EN = 10, ES = 8;            // 적: x y hp dx dy ttl cool respawn
export const P0 = E0 + EN * ES, PN = 8, PS = 4;   // 아이템: x y kind respawn
export const SIZE = P0 + PN * PS;
export const PLAYER_R = 10, ENEMY_R = 12, SIGHT = 380, DAMAGE = 6;

const SIN = new Int32Array(ANG);
for (let i = 0; i < ANG; i++) SIN[i] = Math.round(Math.sin((i / ANG) * 2 * Math.PI) * 16384);
export const sinA = (a) => SIN[a & 4095], cosA = (a) => SIN[(a + 1024) & 4095];

export const pack = (mx, my, aim, fire) => ((mx + 1) & 3) | (((my + 1) & 3) << 2) | ((aim & 4095) << 4) | ((fire ? 1 : 0) << 16);
export const IDLE = pack(0, 0, 0, 0);
export const validInput = (i) => (i & 3) < 3 && ((i >> 2) & 3) < 3 && i >>> 17 === 0;

export class PlainStore {
  constructor() { this.a = new Int32Array(SIZE); }
  get(i) { return this.a[i]; }
  set(i, v) { this.a[i] = v; }
}

function rnd(s) {
  let x = s.get(S.RNG) | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  s.set(S.RNG, x);
  return x >>> 0;
}
function place(s, i) {
  const t = open[rnd(s) % open.length];
  s.set(i, ((t % COLS) * TILE + TILE / 2) * FP);
  s.set(i + 1, (((t / COLS) | 0) * TILE + TILE / 2) * FP);
}
export function init(s, seed) {
  for (let i = 0; i < SIZE; i++) s.set(i, 0);
  s.set(S.RNG, seed | 0 || 0x1234567);
  s.set(S.X, 21 * TILE * FP); s.set(S.Y, 13.5 * TILE * FP);
  s.set(S.HP, 100); s.set(S.AMMO, 60);
  for (let e = 0; e < EN; e++) { place(s, E0 + e * ES); s.set(E0 + e * ES + 2, 3); s.set(E0 + e * ES + 6, 60 + rnd(s) % 60); }
  for (let p = 0; p < PN; p++) { place(s, P0 + p * PS); s.set(P0 + p * PS + 2, p % 3); }
}
const boxFree = (x, y, r) =>
  !isSolidPx(x - r, y - r) && !isSolidPx(x + r, y - r) && !isSolidPx(x - r, y + r) && !isSolidPx(x + r, y + r);

/** px 좌표 두 점 사이에 벽이 없는가 */
export function los(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 6);
  for (let i = 1; i < n; i++) if (isSolidPx(x0 + (dx * i) / n, y0 + (dy * i) / n)) return false;
  return true;
}
export function enemyVisible(s, e) {
  const b = E0 + e * ES;
  if (s.get(b + 2) <= 0) return false;
  const px = s.get(S.X) / FP, py = s.get(S.Y) / FP, x = s.get(b) / FP, y = s.get(b + 1) / FP;
  const dx = x - px, dy = y - py;
  return dx * dx + dy * dy < SIGHT * SIGHT && los(px, py, x, y);
}

export function step(s, input) {
  if (s.get(S.OVER)) return;
  s.set(S.TICK, s.get(S.TICK) + 1);
  const mx = (input & 3) - 1, my = ((input >> 2) & 3) - 1, aim = (input >> 4) & 4095, fire = (input >> 16) & 1;
  s.set(S.AIM, aim);
  // 이동
  let x = s.get(S.X), y = s.get(S.Y);
  const sp = mx && my ? 453 : 640;
  if (mx && boxFree((x + mx * sp) / FP, y / FP, PLAYER_R)) x += mx * sp;
  if (my && boxFree(x / FP, (y + my * sp) / FP, PLAYER_R)) y += my * sp;
  s.set(S.X, x); s.set(S.Y, y);
  const px = x / FP, py = y / FP;
  // 발사 (즉시 명중 판정)
  const cool = s.get(S.COOL);
  if (cool > 0) s.set(S.COOL, cool - 1);
  else if (fire && s.get(S.AMMO) > 0) {
    s.set(S.AMMO, s.get(S.AMMO) - 1); s.set(S.SHOTS, s.get(S.SHOTS) + 1); s.set(S.COOL, 10);
    const cx = cosA(aim) / 16384, sy = sinA(aim) / 16384;
    let best = -1, bestT = SIGHT * 1.2;
    for (let e = 0; e < EN; e++) {
      const b = E0 + e * ES;
      if (s.get(b + 2) <= 0) continue;
      const dx = s.get(b) / FP - px, dy = s.get(b + 1) / FP - py;
      const t = dx * cx + dy * sy, perp = dx * sy - dy * cx;
      if (t > 0 && t < bestT && perp * perp < ENEMY_R * ENEMY_R && los(px, py, px + cx * t, py + sy * t)) { best = e; bestT = t; }
    }
    if (best >= 0) {
      const b = E0 + best * ES, hp = s.get(b + 2) - 1;
      s.set(b + 2, hp); s.set(S.HITS, s.get(S.HITS) + 1);
      if (hp <= 0) {
        s.set(b + 7, 150); s.set(S.KILLS, s.get(S.KILLS) + 1);
        s.set(S.SCORE, s.get(S.SCORE) + 100); s.set(S.GOLD, s.get(S.GOLD) + 5);
      }
    }
  }
  // 적
  for (let e = 0; e < EN; e++) {
    const b = E0 + e * ES;
    if (s.get(b + 2) <= 0) {
      const r = s.get(b + 7) - 1; s.set(b + 7, r);
      if (r <= 0) { place(s, b); s.set(b + 2, 3); s.set(b + 6, 90); }
      continue;
    }
    const ttl = s.get(b + 5);
    if (ttl <= 0) { const q = rnd(s); s.set(b + 3, (q % 3) - 1); s.set(b + 4, ((q >>> 8) % 3) - 1); s.set(b + 5, 30 + ((q >>> 16) % 90)); }
    else s.set(b + 5, ttl - 1);
    const ex = s.get(b), ey = s.get(b + 1), nx = ex + s.get(b + 3) * 300, ny = ey + s.get(b + 4) * 300;
    if (boxFree(nx / FP, ny / FP, ENEMY_R)) { s.set(b, nx); s.set(b + 1, ny); } else s.set(b + 5, 0);
    if (enemyVisible(s, e)) {
      const c = s.get(b + 6) - 1;
      if (c <= 0) {
        const q = rnd(s); s.set(b + 6, 50 + (q % 40));
        if (q & 256) s.set(S.HP, s.get(S.HP) - DAMAGE);
      } else s.set(b + 6, c);
    }
  }
  // 아이템
  for (let p = 0; p < PN; p++) {
    const b = P0 + p * PS, r = s.get(b + 3);
    if (r > 0) { s.set(b + 3, r - 1); if (r === 1) place(s, b); continue; }
    const dx = s.get(b) / FP - px, dy = s.get(b + 1) / FP - py;
    if (dx * dx + dy * dy < 22 * 22) {
      const k = s.get(b + 2);
      if (k === 0) s.set(S.AMMO, Math.min(120, s.get(S.AMMO) + 25));
      else if (k === 1) { s.set(S.GOLD, s.get(S.GOLD) + 10); s.set(S.SCORE, s.get(S.SCORE) + 10); }
      else s.set(S.HP, Math.min(100, s.get(S.HP) + 25));
      s.set(b + 3, 480);
    }
  }
  if (s.get(S.HP) <= 0) { s.set(S.HP, 0); s.set(S.OVER, 1); }
}
export function stateHash(s) {
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < SIZE; i++) { h = Math.imul(h ^ s.get(i), 0x01000193); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13; }
  return h | 0;
}
/** 손 상태(이동/커서/발사) + 현재 위치 → 틱 입력 */
export const handInput = (s, h) => pack(h.mv[0], h.mv[1], Math.round((Math.atan2(h.cur[1] - s.get(S.Y) / FP, h.cur[0] - s.get(S.X) / FP) / 6.283185307179586) * 4096) & 4095, h.fire);
export const summary = (s) => ({
  tick: s.get(S.TICK), hp: s.get(S.HP), ammo: s.get(S.AMMO), gold: s.get(S.GOLD), score: s.get(S.SCORE), kills: s.get(S.KILLS),
  shots: s.get(S.SHOTS), hits: s.get(S.HITS), over: s.get(S.OVER), x: Math.round(s.get(S.X) / FP), y: Math.round(s.get(S.Y) / FP),
});
export { FP } from './map.js';
