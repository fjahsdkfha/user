// 입력 모델. "사람"은 문헌상 반응시간/조준오차 범위를 흉내 낸 합성 모델이며 실제 사람 데이터가 아니다.
import { PlainStore, S, CHUNK, FP, E0, EN, ES, ENEMY_R, enemyVisible, los, pack } from '../src/sim/core.js';
import { Sim, ghostSeed } from '../src/sim/epoch.js';
import { Behavior } from '../src/guard/behavior.js';
import { RunLog } from '../src/guard/record.js';
export const lcg = (n) => { let x = (n * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.283185 * r());
const toAim = (cx, cy, px, py) => Math.round((Math.atan2(cy - py, cx - px) / 6.283185307179586) * 4096) & 4095;
const cl = (v, m) => Math.max(0, Math.min(m, Math.round(v)));
const vis = (s) => { const o = []; const px = s.get(S.X) / FP, py = s.get(S.Y) / FP; for (let e = 0; e < EN; e++) if (enemyVisible(s, e)) { const b = E0 + e * ES, x = s.get(b) / FP, y = s.get(b + 1) / FP; o.push({ e, x, y, d: Math.hypot(x - px, y - py) }); } return o.sort((a, b) => a.d - b.d); };
function walker(r) { let mx = 0, my = 0, t = 0; return () => { if (t-- <= 0) { mx = ((r() * 3) | 0) - 1; my = ((r() * 3) | 0) - 1; t = 20 + r() * 60; } return [mx, my]; }; }

/** 사람 손을 흉내 낸 정교한 봇: 로그정규 부분운동 2~4개가 겹친 이동(신경운동 모델) + 시각 지연 130ms + 끝점 오차 + 손떨림. react(틱), sd(px), move(틱) */
export function human(r, { react = 16, sd = 6, move = 14, spray = 0.3 }) {
  const w = walker(r), erf = (q) => { const t = 1 / (1 + 0.3275911 * Math.abs(q)), e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-q * q); return q < 0 ? -e : e; };
  let cx = 700, cy = 400, tgt = -1, wait = 0, fire = 0, burst = 0, sub = [], age = 0, hist = [], rest = 0;
  const strokes = (dx, dy) => { const K = 2 + ((r() * 3) | 0), o = [], d = Math.hypot(dx, dy); let left = 1; for (let i = 0; i < K; i++) { const a = i === K - 1 ? left : left * (0.55 + r() * 0.4); left -= a; const th = gauss(r) * 0.13; o.push({ x: a * (dx * Math.cos(th) - dy * Math.sin(th)), y: a * (dx * Math.sin(th) + dy * Math.cos(th)), t0: i * move * (0.2 + r() * 0.35), mu: Math.log(move * (0.35 + d / 1500) * (0.8 + r() * 0.4)), s: 0.22 + r() * 0.25, done: 0 }); } return o; };
  return (s) => {
    const v = vis(s); hist.push(v); if (hist.length > 9) hist.shift(); const seen = hist[0], cur = seen.find((q) => q.e === tgt);
    if (!cur) { tgt = -1; fire = 0; if (v.length) { tgt = v[0].e; wait = Math.max(9, react + gauss(r) * react * 0.3); } }
    else if (wait > 0) wait--;
    else if (!sub.length && rest-- <= 0) { const ex = cur.x + gauss(r) * sd - cx, ey = cur.y + gauss(r) * sd - cy; if (Math.hypot(ex, ey) > 7) { sub = strokes(ex, ey); age = 0; } rest = 2 + r() * 9; }
    if (sub.length) { age++; let end = true; for (const q of sub) { const t = age - q.t0; if (t <= 0) { end = false; continue; } const c = 0.5 * (1 + erf((Math.log(t) - q.mu) / (q.s * 1.4142))); cx += q.x * (c - q.done); cy += q.y * (c - q.done); q.done = c; if (c < 0.985) end = false; } if (end || age > 60) sub = []; }
    if (cur && wait <= 0) { if (burst > 0) { burst--; fire = 1; } else { fire = 0; if (Math.hypot(cur.x - cx, cur.y - cy) < 25 && r() < 0.15) burst = r() < spray ? 25 + r() * 40 : 2 + r() * 5; } }
    return pack(...w(), cl(cx + gauss(r) * 0.4, 1279), cl(cy + gauss(r) * 0.4, 767), fire);
  };
}
/** 최소저크 곡선으로 움직이는 정교한 봇. 예전에는 이것을 "사람" 모델로 썼지만 실제 사람은 이렇게 매끄럽지 않다 */
export function jerkBot(r, { react = 16, sd = 6, move = 14, spray = 0.3 }) {
  const w = walker(r); let cx = 700, cy = 400, from = null, to = null, k = 0, dur = 1, tgt = -1, wait = 0, fire = 0, off = [0, 0], burst = 0, hist = [];
  return (s) => {
    const v = vis(s); hist.push(v); if (hist.length > 9) hist.shift(); const seen = hist[0]; // 추적에도 약 130ms 의 시각 지연
    const cur = seen.find((q) => q.e === tgt);
    if (!cur) { tgt = -1; fire = 0; if (v.length) { tgt = v[0].e; wait = Math.max(9, react + gauss(r) * react * 0.25); from = null; } }
    else if (wait > 0) wait--;
    else {
      if (!from) { off = [gauss(r) * sd, gauss(r) * sd]; from = [cx, cy]; k = 0; dur = Math.max(7, move * (0.6 + Math.hypot(cur.x - cx, cur.y - cy) / 400)); }
      if (k < dur) { k++; const u = Math.min(1, k / dur), m = u * u * u * (10 - 15 * u + 6 * u * u); to = [cur.x + off[0], cur.y + off[1]]; cx = from[0] + (to[0] - from[0]) * m; cy = from[1] + (to[1] - from[1]) * m; }
      else {
        cx += (cur.x + off[0] - cx) * 0.18; cy += (cur.y + off[1] - cy) * 0.18;
        if (r() < 0.05) off = [gauss(r) * sd, gauss(r) * sd];
        if (burst > 0) { burst--; fire = 1; } else { fire = 0; if (r() < 0.12) burst = r() < spray ? 25 + r() * 40 : 2 + r() * 5; }
      }
    }
    const jx = gauss(r) * 0.5, jy = gauss(r) * 0.5, px = s.get(S.X) / FP, py = s.get(S.Y) / FP;
    void px; void py; return pack(...w(), cl(cx + jx, 1279), cl(cy + jy, 767), fire);
  };
}
/** 마우스를 마구 흔들며 연사하는 사람 */
export function masher(r) { const w = walker(r); let a = 0, v = 0, f = 0; return () => { v = v * 0.9 + gauss(r) * 12; a += v; if (r() < 0.05) f = !f; return pack(...w(), cl(640 + Math.cos(a / 652) * 300, 1279), cl(384 + Math.sin(a / 652) * 300, 767), f); }; }

export function aimbot(r, { mode = 'snap', noise = 0, delay = 0, smooth = 1, wall = false }) {
  const w = walker(r); let cx = 640, cy = 384, a = 0, tgt = -1, since = 0;
  return (s) => {
    const px = s.get(S.X) / FP, py = s.get(S.Y) / FP, out = (f) => pack(...w(), cl(cx, 1279), cl(cy, 767), f); let v = vis(s);
    if (wall && !v.length) { v = []; for (let e = 0; e < EN; e++) { const b = E0 + e * ES; if (s.get(b + 2) > 0) v.push({ e, x: s.get(b) / FP, y: s.get(b + 1) / FP, d: 0 }); } v.forEach((q) => (q.d = Math.hypot(q.x - px, q.y - py))); v.sort((p, q) => p.d - q.d); }
    let t = v.find((q) => q.e === tgt); if (!t) { t = v[0]; tgt = t ? t.e : -1; since = 0; } since++;
    if (!t || since <= delay) return out(0);
    if (mode === 'trigger') { a += 0.021; cx = px + Math.cos(a) * 160; cy = py + Math.sin(a) * 160; const d = Math.abs(((toAim(t.x, t.y, px, py) - toAim(cx, cy, px, py) + 6144) & 4095) - 2048) * 0.00153 * t.d; return out(d < ENEMY_R - 1); }
    cx += (t.x + gauss(r) * noise - cx) * smooth; cy += (t.y + gauss(r) * noise - cy) * smooth;
    const off = Math.abs(((toAim(t.x, t.y, px, py) - toAim(cx, cy, px, py) + 6144) & 4095) - 2048) * 0.00153 * t.d;
    return out((off < 9 && los(px, py, t.x, t.y)) || wall);
  };
}
export function play(seed, make, ticks = 5400) {
  const r = lcg(seed), m = [seed | 0, (seed * 31) | 0], s = new PlainStore(), log = new RunLog(m), z = lcg(seed ^ 0x3c6ef372), ent = (j) => (log.ent[j] ??= (z() * 4294967296) | 0), sim = new Sim(s, ent), b = new Behavior(ghostSeed(m)), p = make(r); let caught = null, at = 0;
  for (let i = 0; i < ticks && !s.get(S.OVER); i++) { const inp = p(s); b.observe(s, inp, i % CHUNK ? undefined : ent(i / CHUNK)); sim.step(inp); log.push(inp); if (i % 30 === 0 && !caught && (caught = b.verdict())) at = i; }
  return { caught: caught || b.verdict() || b.soft(), at, s, b, log };
}
