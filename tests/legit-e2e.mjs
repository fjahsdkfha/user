// 정상 플레이가 무효 처리되지 않는지 실제 브라우저로 확인: node tests/legit-e2e.mjs <시나리오> [초]
import { spawn } from 'node:child_process';
import { serve } from '../tools/serve.mjs';
import { Ctx, sleep, wander } from '../attacks/lib.mjs';
const name = process.argv[2] || '일반', secs = +(process.argv[3] || 45), { url } = await serve(), c = new Ctx('guarded', url);
await c.open(); await c.start(); const t0 = performance.now(), left = () => secs * 1000 - (performance.now() - t0); let runs = 0, burn = [];
if (name === 'CPU부하') burn = Array.from({ length: 6 }, () => spawn('sh', ['-c', 'while :; do :; done']));
const mouse = (async () => { let x = 640, y = 380, vx = 0, vy = 0; while (left() > 0 && !c.voidAt) { vx = vx * 0.9 + (Math.random() - 0.5) * 24; vy = vy * 0.9 + (Math.random() - 0.5) * 24; x = Math.min(1250, Math.max(30, x + vx)); y = Math.min(740, Math.max(30, y + vy)); await c.aim(x, y); if (Math.random() < 0.08) await c.page.mouse.down(); if (Math.random() < 0.12) await c.page.mouse.up(); await sleep(12); } })();
const life = (async () => { while (left() > 0 && !c.voidAt) { if (c.last.state === 'over') { runs++; await sleep(300); await c.page.keyboard.press('Enter'); await sleep(300); } await sleep(100); } })();
const special = (async () => { let other; while (left() > 3000 && !c.voidAt) {
  if (name === '메인멈춤') await c.page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 1500); });
  if (name === '탭전환') { other ||= await c.page.context().newPage(); await other.bringToFront(); await sleep(2500); await c.page.bringToFront(); }
  if (name === '창크기') { await c.page.setViewportSize({ width: 700 + ((Math.random() * 700) | 0), height: 900 }); }
  if (name === '재시작') { await c.page.keyboard.press('KeyQ'); }
  await sleep(2500); } })();
const walk = (async () => { while (left() > 0 && !c.voidAt) { await wander({ ...c, page: c.page, get last() { return { state: c.last.state }; }, guarded: true }, Math.min(left(), 4000)); await sleep(200); } })();
await Promise.all([mouse, life, special, walk]); await c.page.mouse.up(); if (c.last.state === 'run') await c.stopRun(); runs++; await sleep(500);
c.polling = false; const L = c.line, played = L.reduce((a, q, i) => a + (i && q.tick > L[i - 1].tick ? q.tick - L[i - 1].tick : 0), 0), shots = L.reduce((a, q, i) => a + (i && q.shots > L[i - 1].shots ? q.shots - L[i - 1].shots : 0), 0);
await c.page.reload(); await sleep(name === 'CPU부하' ? 4000 : 1500); const h = await c.hud(); burn.forEach((p) => p.kill());
console.log(JSON.stringify({ name, ok: !c.voidAt && played > 300 && h.state === 'ready' && h.rejected === 0, void: c.line.find((q) => q.state === 'void')?.reason, runs, rejected: h.rejected, state: h.state, playedSec: Math.round(played / 60), shots, saved: await c.page.evaluate(() => JSON.parse(localStorage.runs || '[]').length) }));
await c.close(); process.exit(0);
