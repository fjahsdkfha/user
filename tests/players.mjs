// 입력 모델. "사람"은 문헌상 반응시간/조준오차 범위를 흉내 낸 합성 모델이며 실제 사람 데이터가 아니다.
import { PlainStore, S, FP, E0, EN, ES, ENEMY_R, enemyVisible, los, pack } from '../src/sim/core.js';
import { Sim, secretOf, ghostSeed } from '../src/sim/epoch.js';
import { Behavior } from '../src/guard/behavior.js';
import { RunLog } from '../src/guard/record.js';
export const lcg = (n) => { let x = (n * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.283185 * r());
const toAim = (cx, cy, px, py) => Math.round((Math.atan2(cy - py, cx - px) / 6.283185307179586) * 4096) & 4095;
const vis = (s) => { const o = []; const px = s.get(S.X) / FP, py = s.get(S.Y) / FP; for (let e = 0; e < EN; e++) if (enemyVisible(s, e)) { const b = E0 + e * ES, x = s.get(b) / FP, y = s.get(b + 1) / FP; o.push({ e, x, y, d: Math.hypot(x - px, y - py) }); } return o.sort((a, b) => a.d - b.d); };
function walker(r) { let mx = 0, my = 0, t = 0; return () => { if (t-- <= 0) { mx = ((r() * 3) | 0) - 1; my = ((r() * 3) | 0) - 1; t = 20 + r() * 60; } return [mx, my]; }; }

/** 최소저크 이동 + 끝점 오차 + 보정 + 손떨림. react(틱), sd(px), move(틱) */
export function human(r, { react = 16, sd = 6, move = 14, spray = 0.3 }) {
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
    return pack(...w(), toAim(Math.round(cx + jx), Math.round(cy + jy), px, py), fire);
  };
}
/** 마우스를 마구 흔들며 연사하는 사람 */
export function masher(r) { const w = walker(r); let a = 0, v = 0, f = 0; return () => { v = v * 0.9 + gauss(r) * 12; a += v; if (r() < 0.05) f = !f; return pack(...w(), Math.round(a) & 4095, f); }; }

export function aimbot(r, { mode = 'snap', noise = 0, delay = 0, smooth = 1, wall = false }) {
  const w = walker(r); let a = 0, tgt = -1, since = 0;
  return (s) => {
    const px = s.get(S.X) / FP, py = s.get(S.Y) / FP; let v = vis(s);
    if (wall && !v.length) { v = []; for (let e = 0; e < EN; e++) { const b = E0 + e * ES; if (s.get(b + 2) > 0) v.push({ e, x: s.get(b) / FP, y: s.get(b + 1) / FP, d: 0 }); } v.forEach((q) => (q.d = Math.hypot(q.x - px, q.y - py))); v.sort((p, q) => p.d - q.d); }
    let t = v.find((q) => q.e === tgt); if (!t) { t = v[0]; tgt = t ? t.e : -1; since = 0; } since++;
    if (!t || since <= delay) return pack(...w(), Math.round(a) & 4095, 0);
    if (mode === 'trigger') { a += 14; const d = Math.abs(((toAim(t.x, t.y, px, py) - a + 1e6 * 4096 + 2048) % 4096) - 2048) * 0.00153 * t.d; return pack(...w(), Math.round(a) & 4095, d < ENEMY_R - 1); }
    const want = toAim(t.x + gauss(r) * noise, t.y + gauss(r) * noise, px, py), d = ((want - a + 1e6 * 4096 + 2048) % 4096) - 2048; a += d * smooth;
    return pack(...w(), Math.round(a) & 4095, Math.abs(d) < 30 && los(px, py, t.x, t.y) || wall);
  };
}
export function play(seed, make, ticks = 5400) {
  const r = lcg(seed), m = [seed | 0, (seed * 31) | 0], s = new PlainStore(), sim = new Sim(s, (k) => secretOf(m, k)), b = new Behavior(ghostSeed(m)), p = make(r), log = new RunLog(m); let caught = null, at = 0;
  for (let i = 0; i < ticks && !s.get(S.OVER); i++) { const inp = p(s); b.observe(s, inp); sim.step(inp); log.push(inp); if (i % 30 === 0 && !caught && (caught = b.verdict())) at = i; }
  return { caught, at, s, b, log };
}
