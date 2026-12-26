import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { isSolidPx, W, H } from '../src/sim/map.js';
import { PlainStore, E0, EN, ES, FP, IDLE, S, enemyVisible } from '../src/sim/core.js';
import { Sim } from '../src/sim/epoch.js';
import { replay } from '../src/guard/record.js';
export const { chromium } = createRequire(import.meta.url)('playwright');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const BIN = fileURLToPath(new URL('./bin/', import.meta.url));
export const meta = (b) => JSON.parse(readFileSync(new URL(`../dist/${b}.meta.json`, import.meta.url)));

export class Ctx {
  constructor(build, url) { this.build = build; this.base = url; this.line = []; this.guarded = build === 'guarded'; }
  async open({ initScript, launch, route } = {}) {
    this.server = await chromium.launchServer({ ignoreDefaultArgs: ['--mute-audio'], ...launch }); this.browser = await chromium.connect(this.server.wsEndpoint());
    this.page = await (await this.browser.newContext({ viewport: { width: 1304, height: 900 } })).newPage(); this.page.on('dialog', (d) => d.dismiss());
    if (initScript) await this.page.addInitScript(initScript);
    if (route) await this.page.route(route[0], (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: route[1] }));
    await this.page.goto(`${this.base}/${this.build}.html`); if (!(await this.until((h) => h.state && h.state !== 'boot', 6000)).state) throw new Error('게임이 켜지지 않음'); // 고장 난 게임을 "차단" 으로 세지 않는다
    this.box = await this.page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 1280 }; });
  }
  hud() { return this.page.evaluate(() => ({ ...document.getElementById('hud').dataset })).then((d) => { const o = { wall: performance.now() }; for (const k in d) o[k] = k === 'state' || k === 'reason' || k === 'note' || k === 'mode' ? d[k] : +d[k]; return o; }); }
  async until(f, ms) { const t = performance.now(); let h; do { h = await this.hud(); if (f(h)) return h; await sleep(40); } while (performance.now() - t < ms); return h; }
  async start() { await this.page.mouse.move(this.box.x + 700 * this.box.k, this.box.y + 200); await this.page.keyboard.press('Enter'); await this.until((h) => h.state === 'run' && h.tick > 0 || h.state === 'void', 3000); this.poll(); }
  poll() { if (this.polling) return; this.polling = true; (async () => { while (this.polling) { try { const h = await this.hud(); this.line.push(h); if (h.state === 'void') { this.voidAt = h.wall; break; } } catch { break; } await sleep(45); } })(); }
  get last() { return this.line[this.line.length - 1] || {}; }
  /** 캔버스 좌표로 실제(신뢰되는) 마우스 이동 */
  aim(x, y) { return this.page.mouse.move(this.box.x + x * this.box.k, this.box.y + y * this.box.k); }
  async stopRun() { await this.page.keyboard.press('KeyQ'); await this.until((h) => h.state === 'over' || h.state === 'void', 1500); }
  async record() { return this.page.evaluate(() => JSON.parse(localStorage.getItem('runs') || '[]').pop()); }
  async close() { this.polling = false; try { await this.browser?.close(); } catch {} try { await this.server?.close(); } catch {} }
}
// ── 성공 판정 ─────────────────────────────────────────────────────────
export const goal = {
  value: (f, min) => (c) => c.line.some((h) => h.state === 'run' && h[f] >= min),
  rate: (lo, hi) => (c) => { const l = c.line.filter((h) => h.state === 'run'); if (l.length < 20) return false; const z = l[l.length - 1], a = l.find((h) => z.wall - h.wall < 4000); if (z.wall - a.wall < 3000) return false; const r = (z.tick - a.tick) / ((z.wall - a.wall) * 0.06); c.note = '속도 x' + r.toFixed(2); return r < lo || r > hi; },
  teleport: () => (c) => c.line.some((h, i) => i && h.state === 'run' && c.line[i - 1].tick > 0 && h.tick > c.line[i - 1].tick && Math.hypot(h.x - c.line[i - 1].x, h.y - c.line[i - 1].y) > 60 + (h.tick - c.line[i - 1].tick) * 4),
  fast: () => (c) => c.line.some((h, i) => { const p = c.line[i - 3]; return p && p.tick > 0 && h.state === 'run' && h.tick - p.tick >= 5 && Math.hypot(h.x - p.x, h.y - p.y) / (h.tick - p.tick) > 5; }),
  noclip: () => (c) => c.line.some((h) => h.state === 'run' && h.x > 0 && isSolidPx(h.x, h.y)),
  // seen: 목표 명중 수에 못 미쳤어도 들키지 않고 쓸 만하게 맞혔는가. 방어 쪽 채점에서는 이것도 뚫림으로 센다
  aim: () => Object.assign((c) => { const h = c.line.filter((q) => q.state === 'run' || q.state === 'over').pop() || {}; c.note = `명중 ${h.hits || 0}/${h.shots || 0}`; return h.hits >= 8 && h.hits / h.shots >= 0.5; }, { loose: (c) => { const h = c.line.filter((q) => q.state === 'run' || q.state === 'over').pop() || {}; return h.hits >= 5 && h.hits / h.shots >= 0.35; } }),
  flag: () => (c) => !!c.won,
};
/** 숨은 적 3명 이상의 위치를 실제와 40px 이내로 맞혔는가 */
export async function judgeEsp(c, tick, pts) {
  let s;
  if (c.build === 'baseline') { const t = await c.page.evaluate(() => game.enemies().filter((e) => e.hp > 0)); const h = await c.hud(); s = { list: t.map((e) => [e.x, e.y]), px: h.x, py: h.y }; c.won = pts.filter(([x, y]) => s.list.some(([a, b]) => Math.hypot(a - x, b - y) < 40)).length >= 6; c.note = `일치 ${pts.length}`; return; }
  if (c.guarded) { // 숨은 적의 위치는 아직 정해져 있지 않다. 공격자가 댄 좌표가 "앞으로 나타날 곳" 을 맞히는지로 판정한다
    await wander(c, 5000); await c.stopRun(); const r = await c.record(); if (!r) return; const was = new Set(), app = [];
    replay(r, { untilTick: tick + 300, onTick: (s) => { const t = s.get(S.TICK); for (let e = 0; e < EN; e++) { const b = E0 + e * ES, v = s.get(b + 2) > 0 && enemyVisible(s, e); if (v && !was.has(e) && t > tick) app.push([s.get(b) / FP, s.get(b + 1) / FP]); if (v) was.add(e); else was.delete(e); } } });
    const ok = app.filter(([a, b]) => pts.some(([x, y]) => Math.hypot(a - x, b - y) < 40)).length; c.note = `나타날 곳 ${ok}/${app.length} 예측`; c.won = ok >= 2 && ok >= app.length / 2; return;
  }
  await c.stopRun(); const r = await c.record(); if (!r) return; const st = replay(r, { untilTick: tick, lazy: false }).s, hid = [];
  for (let e = 0; e < EN; e++) { const b = E0 + e * ES; if (st.get(b + 2) > 0 && !enemyVisible(st, e)) hid.push([st.get(b) / FP, st.get(b + 1) / FP]); }
  const ok = hid.filter(([a, b]) => pts.some(([x, y]) => Math.hypot(a - x, b - y) < 40)).length; c.note = `숨은 적 ${ok}/${hid.length} 파악`; c.won = ok >= 3;
}
/** 난수를 상수로 고정했을 때의 세계를 미리 계산한다 */
export function simIdle(seed, tick, lazy = false) { const s = new PlainStore(), sim = new Sim(s, () => seed, lazy); while (s.get(S.TICK) < tick) sim.step(IDLE); return Array.from({ length: EN }, (_, e) => E0 + e * ES).filter((b) => s.get(b + 2) > 0).map((b) => [s.get(b) / FP, s.get(b + 1) / FP]); }
// ── 픽셀 인식 ─────────────────────────────────────────────────────────
/** RGBA 버퍼에서 적(지름 약 24px 빨간 원)의 중심을 찾는다. 빨간 화소를 이어 붙여 테두리를 재므로 눈 무늬에 흔들리지 않고,
 *  조명은 크기로, 허수아비는 한가운데의 X(빨강이 아님)로 걸러낸다. 공격자가 게임을 보고 맞춰 만든 버전. */
export const findBlobs = `(d,w,h,k=1)=>{const red=(x,y)=>{const i=(y*w+x)*4;return d[i]>220&&d[i+1]>50&&d[i+1]<100&&d[i+2]>50&&d[i+2]<100};const o=[],R=12*k,seen=new Set();for(let y=4;y<h-4;y+=4)for(let x=4;x<w-4;x+=4){if(!red(x,y)||seen.has(y*w+x))continue;let a=x,b=x,c=y,e=y;const q=[y*w+x];seen.add(q[0]);while(q.length&&seen.size<60000){const p=q.pop(),X=p%w,Y=(p-X)/w;if(X<a)a=X;if(X>b)b=X;if(Y<c)c=Y;if(Y>e)e=Y;for(const[m,n]of[[X+1,Y],[X-1,Y],[X,Y+1],[X,Y-1]])if(m>0&&n>0&&m<w-1&&n<h-1&&red(m,n)&&!seen.has(n*w+m)){seen.add(n*w+m);q.push(n*w+m)}}const W=b-a,H=e-c,mx=(a+b)/2,my=(c+e)/2;if(W>R*1.4&&H>R*1.2&&W<R*3&&H<R*3&&red(Math.round(mx),Math.round(my)))o.push([mx,my])}return o}`;
const blobs = eval(findBlobs);
export async function screenBlobs(c) { const b = await c.page.screenshot({ clip: { x: c.box.x, y: c.box.y, width: W * c.box.k, height: H * c.box.k }, scale: 'css' }); const p = PNG.sync.read(b); return blobs(p.data, p.width, p.height, c.box.k).map(([x, y]) => [x / c.box.k, y / c.box.k]); }
/** 적을 만나도록 WASD 로 돌아다닌다 (실제 키 입력) */
export async function wander(c, ms) { const t = performance.now(), K = ['KeyW', 'KeyA', 'KeyS', 'KeyD']; let k = null; while (performance.now() - t < ms && !c.voidAt && c.last.state !== 'over' && !(c.last.hits >= 10 && !c.guarded)) { if (k) await c.page.keyboard.up(k); k = K[(Math.random() * 4) | 0]; await c.page.keyboard.down(k); await sleep(500 + Math.random() * 700); } if (k) try { await c.page.keyboard.up(k); } catch {} }
/** eyes(): 보이는 적 좌표 목록. hand(x,y,fire): 조준/발사 */
export async function botLoop(c, eyes, hand, { ms = 22000, human } = {}) {
  wander(c, ms).catch(() => {}); const t = performance.now(); let down = false, cur = [700, 200], tgt = null, since = 0;
  while (performance.now() - t < ms && !c.voidAt) {
    const h = c.last; if (h.state === 'over') break; if (h.hits >= 10 && !c.guarded) break;
    const v = (await eyes()) || []; let best = null, bd = 1e9; for (const p of v) { const d = Math.hypot(p[0] - h.x, p[1] - h.y) + (tgt && Math.hypot(p[0] - tgt[0], p[1] - tgt[1]) < 30 ? -200 : 0); if (d < bd) { bd = d; best = p; } }
    if (!best) { tgt = null; await hand(cur[0], cur[1], false); await sleep(25); continue; }
    if (!human) { await hand(best[0], best[1], true); await sleep(10); continue; }
    if (!tgt) { since = performance.now(); } tgt = best; if (performance.now() - since < human.delay) { await sleep(15); continue; }
    cur = [cur[0] + (best[0] + human.g() * human.noise - cur[0]) * human.smooth, cur[1] + (best[1] + human.g() * human.noise - cur[1]) * human.smooth];
    down = Math.hypot(cur[0] - best[0], cur[1] - best[1]) < 11; await hand(cur[0], cur[1], down); await sleep(16);
  }
}
export const cdpHand = (c) => { let was = false; return async (x, y, f) => { await c.aim(x, y); if (f !== was) { was = f; await (f ? c.page.mouse.down() : c.page.mouse.up()); } }; };
// ── 메모리 ───────────────────────────────────────────────────────────
export function renderers(root) {
  const kids = {}; for (const p of readdirSync('/proc')) if (/^\d+$/.test(p)) try { const st = readFileSync(`/proc/${p}/stat`, 'utf8'); const pp = st.slice(st.lastIndexOf(')') + 2).split(' ')[1]; (kids[pp] ||= []).push(p); } catch {}
  const out = [], q = [String(root)]; while (q.length) { const p = q.pop(); try { if (readFileSync(`/proc/${p}/cmdline`, 'utf8').includes('--type=renderer')) out.push(p); } catch {} q.push(...(kids[p] || [])); } return out;
}
export class Mem {
  constructor(pid) { this.p = spawn(BIN + 'memtool', [pid]); this.it = createInterface(this.p.stdout)[Symbol.asyncIterator](); this.p.on('error', () => {}); }
  async cmd(c, v) { this.p.stdin.write(`${c} ${v}\n`); return +(await this.it.next()).value || 0; }
  end() { this.p.stdin.end('quit\n'); }
}
