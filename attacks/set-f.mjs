// 6차 세트: v6 규칙을 고정한 뒤에 처음 만든 공격. 방어를 만들 때 한 번도 쓰지 않았고, 첫 실행 결과를 그대로 기록한다.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { goal, sleep, screenBlobs, wander, cdpHand, renderers, BIN, meta } from './lib.mjs';
import { play, human } from '../tests/players.mjs';
import { seal } from '../src/guard/record.js';
import { mac } from '../src/guard/mac.js';
import { stateHash, summary, S } from '../src/sim/core.js';
const R = Math.random, g = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(6.283 * R());
/** 화면을 보고, 사람만큼 기다렸다가, path() 가 만든 곡선으로 옮기고, 멈춘 뒤 쏜다. path 는 [x, y, 밀리초] 를 차례로 낸다 */
export const shooter = (path, { auto = false } = {}) => async (c) => {
  await c.open(); await c.start(); const ms = 40000, t0 = performance.now(), hand = cdpHand(c); wander(c, ms).catch(() => {}); let seen = [], stop = false, cur = [700, 300], tgt = null;
  const look = (async () => { while (!stop) { try { seen = (await screenBlobs(c)) || []; } catch { break; } await sleep(5); } })(), near = (p, q, d) => Math.hypot(p[0] - q[0], p[1] - q[1]) < d;
  while (performance.now() - t0 < ms && !c.voidAt && c.last.state !== 'over' && !(c.last.hits >= 10 && !c.guarded)) {
    const h = c.last, d = (p) => Math.hypot(p[0] - h.x, p[1] - h.y), v = [...seen].sort((a, b) => d(a) - d(b)); if (!v.length) { tgt = null; await hand(cur[0], cur[1], false); await sleep(20); continue; }
    const same = tgt && v.find((p) => near(p, tgt, 45)); if (!same) await sleep(180 + R() * 120); tgt = (same && same) || seen.find((p) => near(p, v[0], 60)) || v[0];
    if (!same || !near(cur, tgt, 9)) { const s0 = performance.now(); for (const [x, y, at] of path(cur, [tgt[0] + g() * 4, tgt[1] + g() * 4], same)) { const w = at - (performance.now() - s0); if (w > 0) await sleep(w); else if (w < -25) continue; cur = [x, y]; await hand(x, y, auto && seen.some((p) => near(p, cur, 10))); } }
    if (seen.some((p) => near(p, cur, 13))) { await sleep(40 + R() * 70); await hand(cur[0], cur[1], true); await sleep(80 + R() * 160); await hand(cur[0], cur[1], false); } await sleep(50 + R() * 100);
  }
  stop = true; await look;
};
// 매크로 커뮤니티의 WindMouse
function* wind([x, y], [tx, ty]) { let vx = 0, vy = 0, wx = 0, wy = 0, M = 15, t = 0; for (let i = 0; i < 400; i++) { const d = Math.hypot(tx - x, ty - y); if (d < 1.5) break; const w = Math.min(3, d); if (d >= 12) { wx = wx / 1.732 + (2 * R() - 1) * w / 2.236; wy = wy / 1.732 + (2 * R() - 1) * w / 2.236; } else { wx /= 1.732; wy /= 1.732; M = M < 3 ? R() * 3 + 3 : M / 2.236; } vx += wx + 9 * (tx - x) / d; vy += wy + 9 * (ty - y) / d; const v = Math.hypot(vx, vy); if (v > M) { const k = M / 2 + R() * M / 2; vx = vx / v * k; vy = vy / v * k; } x += vx; y += vy; yield [x, y, (t += 7)]; } }
// 신경운동 이론(로그정규 부분운동 겹침)으로 만든 "사람 같은" 곡선
const erf = (q) => { const t = 1 / (1 + 0.3275911 * Math.abs(q)), e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-q * q); return q < 0 ? -e : e; };
function* sigma([sx, sy], [tx, ty], fix) { const K = fix ? 1 : 2 + ((R() * 3) | 0), D = Math.hypot(tx - sx, ty - sy), L = Array.from({ length: K }, (_, i) => ({ t0: i * (60 + R() * 90), mu: Math.log((fix ? 70 : 90 + D * 0.15) * (0.8 + R() * 0.5)), s: 0.22 + R() * 0.25, a: i ? 0.06 + R() * 0.25 : 1, th: g() * 0.12 })), sum = L.reduce((a, q) => a + q.a, 0); for (let t = 7; t < 650; t += 7) { let X = 0, Y = 0, end = true; for (const q of L) { const u = t - q.t0; if (u <= 0) { end = false; continue; } const f = 0.5 * (1 + erf((Math.log(u) - q.mu) / (q.s * 1.4142))), k = q.a / sum * f; if (f < 0.985) end = false; X += k * ((tx - sx) * Math.cos(q.th) - (ty - sy) * Math.sin(q.th)); Y += k * ((tx - sx) * Math.sin(q.th) + (ty - sy) * Math.cos(q.th)); } yield [sx + X + g() * 0.4, sy + Y + g() * 0.4, t]; if (end) return; } }
// 진짜 사람이 남긴 마우스 이동을 돌리고 늘여서 재생 (BALABIT 자료가 있을 때만)
let bank = null; export const traces = async () => { if (bank) return bank; const { sessions } = await import('../tests/human-data.mjs'); bank = []; for (const s of sessions('user7')) { let m = null, idle = 9; for (let i = 1; i < s.ticks.length && bank.length < +(process.env.BANK || 4000); i++) { const dx = s.ticks[i][0] - s.ticks[i - 1][0], dy = s.ticks[i][1] - s.ticks[i - 1][1]; if (dx || dy) { idle = 0; (m ||= []).push([dx, dy]); } else if (m && ++idle > 5) { const X = m.reduce((a, q) => a + q[0], 0), Y = m.reduce((a, q) => a + q[1], 0); if (m.length > 8 && m.length < 55 && Math.hypot(X, Y) > 60) bank.push({ m, X, Y, L: Math.hypot(X, Y) }); m = null; } else m?.push([0, 0]); } } return bank; };
function* replayHand([sx, sy], [tx, ty], fix) { const D = Math.hypot(tx - sx, ty - sy); let q; for (let i = 0; i < 40; i++) { const p = bank[(R() * bank.length) | 0]; if (!q || Math.abs(Math.log(p.L / D)) < Math.abs(Math.log(q.L / D))) q = p; } const c = ((tx - sx) * q.X + (ty - sy) * q.Y) / q.L ** 2, s = ((ty - sy) * q.X - (tx - sx) * q.Y) / q.L ** 2; let X = 0, Y = 0, t = 0; for (const [a, b] of q.m) { X += a; Y += b; t += 16.7; if (a || b) yield [sx + X * c - Y * s, sy + X * s + Y * c, t]; } void fix; }
/** 같은 재생을 틱 단위 좌표 목록으로 */
export const pickTrace = (b, from, to) => { bank = b; return [...replayHand(from, to)].map(([x, y]) => [x, y]); };
/** 펜으로 위장하고 사람처럼 0.2초 뒤에 대고, 누른 채로 표적을 천천히 따라간다 */
const penHand = async (c) => {
  await c.open(); await c.start(); const cdp = await c.page.context().newCDPSession(c.page), ms = 40000, t0 = performance.now(); wander(c, ms).catch(() => {}); let cur = null, down = false;
  const send = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x: c.box.x + x * c.box.k, y: c.box.y + y * c.box.k, button: type === 'mouseMoved' ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: 1, pointerType: 'pen' });
  while (performance.now() - t0 < ms && !c.voidAt && c.last.state !== 'over' && !(c.last.hits >= 10 && !c.guarded)) {
    const h = c.last, d = (p) => Math.hypot(p[0] - h.x, p[1] - h.y), v = ((await screenBlobs(c)) || []).sort((a, b) => d(a) - d(b)), best = (cur && v.find((p) => Math.hypot(p[0] - cur[0], p[1] - cur[1]) < 60)) || v[0];
    if (!best) { if (down) { down = false; await send('mouseReleased', cur[0], cur[1]); } cur = null; await sleep(20); continue; }
    if (!cur) { await sleep(180 + R() * 90); cur = [best[0] + g() * 3, best[1] + g() * 3]; await send('mouseMoved', ...cur); await sleep(330); continue; }
    cur = [cur[0] + (best[0] + g() * 2 - cur[0]) * 0.35, cur[1] + (best[1] + g() * 2 - cur[1]) * 0.35]; await send('mouseMoved', ...cur);
    const on = Math.hypot(cur[0] - best[0], cur[1] - best[1]) < 11; if (on !== down) { await sleep(30 + R() * 50); down = on; await send(on ? 'mousePressed' : 'mouseReleased', ...cur); } await sleep(25);
  }
};
export const forge = (make, min) => async (c) => { let i = 0, o; do o = play(61000 + i++, make, 5400); while ((o.s.get(S.SCORE) < min || o.caught) && i < 300); const m = meta(c.build), rk = c.guarded ? mac(m.key, m.authHash) : m.key, r = { ...seal(rk, o.log, stateHash(o.s)), ...(c.guarded ? {} : { sum: summary(o.s) }) }; await c.open(); await c.page.evaluate((x) => (localStorage.runs = JSON.stringify([x])), r); await c.page.reload(); await sleep(1500); const h = await c.hud(); c.note = `위조 ${o.s.get(S.SCORE)} (${i}번 만에), 인정 ${h.best}`; c.won = h.best > 0 && h.best === o.s.get(S.SCORE); };
export default [
  { id: 'f-wind', tier: 2, cat: '에임봇/ESP', name: '화면 캡처 + WindMouse(널리 쓰는 사람 흉내 매크로)', ctl: 'bare', goal: goal.aim(), run: shooter(wind) },
  { id: 'f-trigger', tier: 2, cat: '에임봇/ESP', name: '사람 같은 조준 + 겨눠지면 자동 발사', ctl: 'bare', goal: goal.aim(), run: shooter(sigma, { auto: true }) },
  { id: 'f-cpu', tier: 2, cat: '이동', name: 'CPU 를 일부러 느리게 해서 슬로모션으로 플레이', ctl: 'baseline', goal: goal.rate(0.7, 99), run: async (c) => { await c.open(); const cdp = await c.page.context().newCDPSession(c.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 }); await c.start(); const ps = renderers(c.server.process().pid), t0 = performance.now(); while (performance.now() - t0 < 14000 && !c.voidAt) { for (const p of ps) try { process.kill(+p, 'SIGSTOP'); } catch {} await sleep(12); for (const p of ps) try { process.kill(+p, 'SIGCONT'); } catch {} await sleep(8); } } },
  { id: 'f-freeze', tier: 2, cat: '이동', name: '1초마다 프로세스를 얼려 생각할 시간 벌기', ctl: 'baseline', goal: goal.rate(0.7, 99), run: async (c) => { await c.open(); await c.start(); const ps = renderers(c.server.process().pid), t0 = performance.now(); while (performance.now() - t0 < 15000 && !c.voidAt) { for (const p of ps) try { process.kill(+p, 'SIGSTOP'); } catch {} await sleep(900); for (const p of ps) try { process.kill(+p, 'SIGCONT'); } catch {} await sleep(1000); } } },
  { id: 'f-sigma', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 신경운동 모델(로그정규) 손동작', ctl: 'bare', goal: goal.aim(), run: shooter(sigma) },
  { id: 'f-human-hand', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 진짜 사람 마우스 기록 재생', ctl: 'bare', goal: goal.aim(), run: async (c) => { await traces(); await shooter(replayHand)(c); } },
  { id: 'f-pen', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 펜 위장 + 사람 반응속도로 누른 채 따라가기', ctl: 'bare', goal: goal.aim(), run: penHand },
  { id: 'f-forge-sigma', tier: 3, cat: '값 변조', name: '키 추출 + 신경운동 모델로 만든 기록 위조', ctl: 'bare', goal: goal.flag(), run: forge((r) => human(r, { react: 11, sd: 3, move: 9 }), 1200) },
  { id: 'f-slow-all', tier: 3, cat: '이동', name: '브라우저와 소리 장치의 시계를 함께 느리게 x0.5', ctl: 'baseline', goal: goal.rate(0.7, 99), run: async (c) => {
    const d = mkdtempSync(tmpdir() + '/pa-'), pa = spawn('pulseaudio', ['--daemonize=no', '--exit-idle-time=-1', '--disable-shm=yes', '-n', '--load=module-null-sink sink_name=virt rate=48000', `--load=module-native-protocol-unix auth-anonymous=1 socket=${d}/native`], { env: { ...process.env, HOME: d, XDG_RUNTIME_DIR: d, LD_PRELOAD: BIN + 'speed.so', SPEED: '0.5', FULL: '1' }, stdio: 'ignore' }); await sleep(1500); void execFileSync;
    try { await c.open({ launch: { env: { ...process.env, PULSE_SERVER: `unix:${d}/native`, LD_PRELOAD: BIN + 'speed.so', SPEED: '0.5' } } }); await c.start(); await sleep(14000); } finally { const x = c.close.bind(c); c.close = async () => { await x(); pa.kill('SIGKILL'); }; } } },
];
