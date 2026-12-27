// 7차 세트: 최종판(진짜 사람 기록만으로 다시 학습한 v7)을 고정한 뒤 처음 만든 공격. 첫 실행 결과를 그대로 기록한다.
import { goal, sleep, screenBlobs, wander } from './lib.mjs';
import { shooter, forge, traces, pickTrace } from './set-f.mjs';
import { Moves, logit } from '../src/guard/moves.js';
import { curX, curY, pack, enemyVisible, E0, EN, ES, FP } from '../src/sim/core.js';
const R = Math.random, g = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(6.283 * R());
/** 매끄러운 무작위 시간 왜곡과 옆흔들림: 학습에 넣지 않은 곡선 */
function* warp([sx, sy], [tx, ty], fix) {
  const A = [g(), g(), g(), g()], B = [g(), g(), g(), g()], D = Math.hypot(tx - sx, ty - sy), T = (fix ? 110 : 230 + D * 0.5) * (0.8 + R() * 0.5);
  for (let t = 7; t <= T; t += 7) { const u = t / T; let w = u, l = 0; for (let k = 0; k < 4; k++) { const q = Math.sin(Math.PI * (k + 1) * u) / (k + 1); w += 0.05 * A[k] * q; l += 0.035 * B[k] * q; } w = Math.max(0, Math.min(1, w)); const e = w * w * (3 - 2 * w); yield [sx + (tx - sx) * e - (ty - sy) * l + g() * 0.4, sy + (ty - sy) * e + (tx - sx) * l + g() * 0.4, t]; }
}
/** 공개된 탐지기를 손에 들고, 후보 곡선 30개 중 가장 사람 같다고 나오는 것을 골라 쓴다 */
function* vetted(from, to, fix) {
  let best = null, bs = 1e9; for (let i = 0; i < 30; i++) { const c = [...warp(from, to, fix)]; let s = 0; const m = new Moves((f) => { s = logit(f); }); let k = 0; for (let t = 0; t < c[c.length - 1][2] + 200; t += 33.3) { while (k < c.length - 1 && c[k + 1][2] <= t) k++; m.push(Math.round(c[k][0]), Math.round(c[k][1])); } if (s < bs) { bs = s; best = c; } } yield* best;
}
/** 휴대폰인 척 화면 스틱을 실제 터치 이벤트로 조작하는 봇 */
const stickBot = async (c) => {
  await c.open(); const cdp = await c.page.context().newCDPSession(c.page); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await c.page.evaluate(() => document.body.classList.add('touch')); await c.start();
  const pad = await c.page.evaluate(() => { const b = document.getElementById('padAim').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; }), ms = 40000, t0 = performance.now(); wander(c, ms).catch(() => {}); let down = false, a = 0;
  const send = (type, ang) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: pad.x + Math.cos(ang) * pad.r * 0.8, y: pad.y + Math.sin(ang) * pad.r * 0.8, id: 1 }] });
  while (performance.now() - t0 < ms && !c.voidAt && c.last.state !== 'over' && !(c.last.hits >= 10 && !c.guarded)) {
    const h = c.last, v = ((await screenBlobs(c)) || []).sort((p, q) => Math.hypot(p[0] - h.x, p[1] - h.y) - Math.hypot(q[0] - h.x, q[1] - h.y)); if (!v.length) { if (down) { await send('touchEnd'); down = false; } await sleep(20); continue; }
    if (!down) await sleep(170 + R() * 90); a = Math.atan2(v[0][1] - h.y, v[0][0] - h.x) + g() * 0.02; await send(down ? 'touchMove' : 'touchStart', a); down = true; await sleep(30 + R() * 20);
  }
};
/** 진짜 사람 손 기록으로 조준하는 가상 플레이어: 기록 위조용 */
export const handBot = (bank) => (r) => { let cur = [700, 300], q = [], tgt = -1, wait = 0, hold = 0, k = 0, mv = [1, 1]; return (s) => {
  if (k++ % 50 === 0) mv = [(r() * 3) | 0, (r() * 3) | 0]; const v = []; for (let e = 0; e < EN; e++) if (enemyVisible(s, e)) v.push([s.get(E0 + e * ES) / FP, s.get(E0 + e * ES + 1) / FP, e]); const t = v.find((p) => p[2] === tgt); let fire = 0;
  if (q.length) cur = q.shift(); else if (!t) { if (v.length) { tgt = v[0][2]; wait = 12 + r() * 10; } } else if (wait > 0) wait--; else if (Math.hypot(t[0] - cur[0], t[1] - cur[1]) > 10) { q = pickTrace(bank, cur, [t[0] + g() * 4, t[1] + g() * 4]); wait = 3 + r() * 9; } else if (hold <= 0 && r() < 0.12) hold = 6 + r() * 20;
  if (hold > 0) { hold--; fire = 1; } return pack(mv[0] - 1, mv[1] - 1, Math.max(0, Math.min(1279, Math.round(cur[0]))), Math.max(0, Math.min(767, Math.round(cur[1]))), fire); }; };
void curX; void curY;
export default [
  { id: 'g-warp', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 학습에 없던 무작위 왜곡 곡선', ctl: 'bare', goal: goal.aim(), run: shooter(warp) },
  { id: 'g-vetted', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 공개된 탐지기로 미리 검사해 통과하는 곡선만 사용', ctl: 'bare', goal: goal.aim(), run: shooter(vetted) },
  { id: 'g-stick', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 휴대폰 화면 스틱 조작 봇', ctl: 'bare', goal: goal.aim(), run: stickBot },
  { id: 'g-forge-hand', tier: 3, cat: '값 변조', name: '키 추출 + 진짜 사람 손 기록으로 만든 기록 위조', ctl: 'bare', goal: goal.flag(), run: async (c) => forge(handBot(await traces()), 600)(c) },
];
