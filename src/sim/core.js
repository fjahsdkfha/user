// 결정론적 시뮬레이션. 같은 (seed, 입력열) 이면 어디서 돌려도 같은 결과가 나온다.
// 입력은 "이동 방향 + 커서 위치 + 발사" 뿐이라 텔레포트/무적/돈 추가는 입력으로 표현할 방법이 없다.
import { TILE, COLS, FP, W, H, solid, open, isSolidPx } from './map.js';

export const TICK_HZ = 60, TICK_MS = 1000 / 60;
export const ANG = 4096;
export const S = { TICK: 0, RNG: 1, X: 2, Y: 3, HP: 4, AMMO: 5, GOLD: 6, SCORE: 7, KILLS: 8, COOL: 9, SHOTS: 10, HITS: 11, OVER: 12, AIM: 13 };
export const E0 = 16, EN = 10, ES = 8;            // 적: x y hp dx dy ttl cool respawn
export const P0 = E0 + EN * ES, PN = 8, PS = 4;   // 아이템: x y kind respawn
export const SIZE = P0 + PN * PS;
export const PLAYER_R = 10, ENEMY_R = 12, SIGHT = 380, DAMAGE = 6;
export const CHUNK = 6; // 6틱(0.1초)마다 새 난수가 들어온다. 그 전에는 누구도(워커 자신도) 다음 난수를 모른다
/** 회피 방향. 난수 한 개에서 바로 나오므로 상태를 보지 않고도 검증할 수 있고, 네 방향이 정확히 반반이다. */
export function dodge(ent, e) { let h = Math.imul(ent ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(e + 1, 0x85ebca6b); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 13; return [(h & 1) * 2 - 1, ((h >>> 7) & 1) * 2 - 1]; }
/** 적 e 가 구간 j 의 첫 틱에 방향을 새로 뽑는가 (0.2초마다, 적마다 엇갈리게) */
export const turns = (j, e) => ((j + e) & 1) === 0;

const SIN = new Int32Array(ANG);
for (let i = 0; i < ANG; i++) SIN[i] = Math.round(Math.sin((i / ANG) * 2 * Math.PI) * 16384);
export const sinA = (a) => SIN[a & 4095], cosA = (a) => SIN[(a + 1024) & 4095];

/** 입력 단어: 이동 2+2비트, 발사 1, 커서 x 11 / y 10, 터치 1 */
export const pack = (mx, my, cx, cy, fire, touch = 0) => ((mx + 1) & 3) | (((my + 1) & 3) << 2) | ((fire ? 1 : 0) << 4) | (cx << 5) | (cy << 16) | ((touch ? 1 : 0) << 26);
export const IDLE = pack(0, 0, 0, 0, 0);
export const curX = (i) => (i >> 5) & 2047, curY = (i) => (i >> 16) & 1023, isTouch = (i) => (i >> 26) & 1;
export const validInput = (i) => i >>> 27 === 0 && (i & 3) < 3 && ((i >> 2) & 3) < 3 && curX(i) < W && curY(i) < H;
/** 이번 틱의 조준각. 터치는 회전 속도를 틱당 4.5도로 제한한다 (터치 표시를 켜서 순간조준을 숨길 수 없다). */
export function aimOf(s, i) {
  const a = Math.round((Math.atan2(curY(i) - s.get(S.Y) / FP, curX(i) - s.get(S.X) / FP) / 6.283185307179586) * 4096) & 4095;
  if (!isTouch(i)) return a;
  const old = s.get(S.AIM), d = ((a - old + 6144) & 4095) - 2048;
  return (old + Math.max(-51, Math.min(51, d))) & 4095;
}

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
export function init(s, seed, lazy) {
  for (let i = 0; i < SIZE; i++) s.set(i, 0);
  s.set(S.RNG, seed | 0 || 0x1234567);
  s.set(S.X, 21 * TILE * FP); s.set(S.Y, 13.5 * TILE * FP);
  s.set(S.HP, 100); s.set(S.AMMO, 60);
  if (lazy) { // 적과 아이템은 "아직 정해지지 않은" 상태로 시작한다 (x = 0)
    for (let e = 0; e < EN; e++) { const b = E0 + e * ES; s.set(b + 2, 3); s.set(b + 5, FAR); }
    for (let p = 0; p < PN; p++) s.set(P0 + p * PS + 2, p % 3);
    return;
  }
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
  if (s.get(b + 2) <= 0 || !s.get(b)) return false;
  const px = s.get(S.X) / FP, py = s.get(S.Y) / FP, x = s.get(b) / FP, y = s.get(b + 1) / FP;
  const dx = x - px, dy = y - py;
  return dx * dx + dy * dy < SIGHT * SIGHT && los(px, py, x, y);
}

const FAR = 240; // 놓친 지 4초가 지나면 어디에나 있을 수 있다
const sees = (px, py, x, y) => (x - px) ** 2 + (y - py) ** 2 < SIGHT * SIGHT && los(px, py, x, y);
/** 직전에 안 보이던 곳 하나를 뽑는다. 못 찾으면 null */
function unseen(s, ox, oy, lx, ly, reach, r) {
  for (let k = 0; k < 6; k++) {
    let x, y; const q = rnd(s);
    if (reach) { x = lx + ((q & 1023) / 511.5 - 1) * reach; y = ly + (((q >>> 10) & 1023) / 511.5 - 1) * reach; }
    else { const t = open[q % open.length], w = rnd(s); x = ((t % COLS) + (w & 255) / 256) * TILE; y = (((t / COLS) | 0) + ((w >>> 8) & 255) / 256) * TILE; }
    if (boxFree(x, y, r) && !sees(ox, oy, x, y)) return [x, y];
  }
  return null;
}
// 숨은 적은 위치가 없다. 매 틱 "있을 법한 곳"을 하나 새로 뽑고, 그곳이 방금 시야에 들어왔을 때만 진짜가 된다.
// 균등하게 돌아다니는 적과 만나는 빈도는 같지만, 만나기 전에는 어디에도 기록되지 않으므로 훔쳐볼 정보가 없다.
function lazyWorld(s, ox, oy, px, py, ent) {
  const t = s.get(S.TICK) - 1;
  for (let e = 0; e < EN; e++) {
    const b = E0 + e * ES;
    if (s.get(b + 2) <= 0) { const r = s.get(b + 7) - 1; s.set(b + 7, r); s.set(b, 0); s.set(b + 1, 0); if (r <= 0) { s.set(b + 2, 3); s.set(b + 5, FAR); } continue; }
    if (!s.get(b)) {
      const lt = Math.min(FAR, s.get(b + 5) + 1); s.set(b + 5, lt);
      const u = unseen(s, ox, oy, s.get(b + 3) / FP, s.get(b + 4) / FP, lt < FAR ? 10 + lt * 1.6 : 0, ENEMY_R); if (!u) continue;
      const q = rnd(s), x = u[0] + ((q & 1) * 2 - 1) * 1.4, y = u[1] + ((q & 2) - 1) * 1.4;
      if ((x - px) ** 2 + (y - py) ** 2 < 4900 || !boxFree(x, y, ENEMY_R) || !sees(px, py, x, y)) continue;
      s.set(b, Math.round(x * FP)); s.set(b + 1, Math.round(y * FP)); s.set(b + 3, ((q >>> 3) & 1) * 2 - 1); s.set(b + 4, ((q >>> 4) & 1) * 2 - 1); s.set(b + 5, 0); s.set(b + 6, 45 + ((q >>> 8) % 45)); continue;
    }
    if (ent !== null && turns(t / CHUNK, e)) { const d = dodge(ent, e); s.set(b + 3, d[0]); s.set(b + 4, d[1]); }
    let w = s.get(b + 5); if (w < 9) { const q = rnd(s); w = (40 + (q % 80)) * 9 + ((q >>> 8) % 9); } else w -= 9; s.set(b + 5, w);
    const dir = w % 9, vx = s.get(b + 3) * 333 + ((dir % 3) - 1) * 180, vy = s.get(b + 4) * 333 + (((dir / 3) | 0) - 1) * 180, x = s.get(b), y = s.get(b + 1);
    if (boxFree((x + vx) / FP, y / FP, ENEMY_R)) s.set(b, x + vx);
    if (boxFree(s.get(b) / FP, (y + vy) / FP, ENEMY_R)) s.set(b + 1, y + vy);
    if (!enemyVisible(s, e)) { s.set(b + 3, s.get(b)); s.set(b + 4, s.get(b + 1)); s.set(b + 5, 0); s.set(b, 0); s.set(b + 1, 0); continue; }
    attack(s, b);
  }
  for (let p = 0; p < PN; p++) {
    const b = P0 + p * PS; if (s.get(b) || s.get(b + 3) > 0) continue;
    const u = unseen(s, ox, oy, 0, 0, 0, 8); if (!u) continue;
    const x = (((u[0] / TILE) | 0) + 0.5) * TILE, y = (((u[1] / TILE) | 0) + 0.5) * TILE;
    if (!sees(ox, oy, x, y) && sees(px, py, x, y)) { s.set(b, x * FP); s.set(b + 1, y * FP); }
  }
}
function attack(s, b) {
  const c = s.get(b + 6) - 1; if (c > 0) return s.set(b + 6, c);
  const q = rnd(s); s.set(b + 6, 50 + (q % 40)); if (q & 256) s.set(S.HP, s.get(S.HP) - DAMAGE);
}

/** lazy: 숨은 적을 미루는 방식. ent: 이번 틱이 구간의 시작이면 새 난수, 아니면 null */
export function step(s, input, lazy = false, ent = null) {
  if (s.get(S.OVER)) return;
  s.set(S.TICK, s.get(S.TICK) + 1);
  const mx = (input & 3) - 1, my = ((input >> 2) & 3) - 1, aim = aimOf(s, input), fire = (input >> 4) & 1;
  s.set(S.AIM, aim);
  // 이동
  let x = s.get(S.X), y = s.get(S.Y); const ox = x / FP, oy = y / FP;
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
      if (s.get(b + 2) <= 0 || !s.get(b)) continue;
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
  if (lazy) lazyWorld(s, ox, oy, px, py, ent);
  else for (let e = 0; e < EN; e++) {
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
    if (enemyVisible(s, e)) attack(s, b);
  }
  // 아이템
  for (let p = 0; p < PN; p++) {
    const b = P0 + p * PS, r = s.get(b + 3);
    if (r > 0) { s.set(b + 3, r - 1); if (r === 1) { if (lazy) { s.set(b, 0); s.set(b + 1, 0); } else place(s, b); } continue; }
    if (!s.get(b)) continue;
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
export const summary = (s) => ({
  tick: s.get(S.TICK), hp: s.get(S.HP), ammo: s.get(S.AMMO), gold: s.get(S.GOLD), score: s.get(S.SCORE), kills: s.get(S.KILLS),
  shots: s.get(S.SHOTS), hits: s.get(S.HITS), over: s.get(S.OVER), x: Math.round(s.get(S.X) / FP), y: Math.round(s.get(S.Y) / FP),
});
export { FP } from './map.js';
