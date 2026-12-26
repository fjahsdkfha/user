// 5차 세트: 펜·터치 입력이 마우스 검사(운동 분석, aim-hop)를 받지 않는 점을 노린다.
import { goal, sleep, screenBlobs, wander } from './lib.mjs';
const g = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.283 * Math.random());
const penBot = (delay, noise) => async (c) => {
  await c.open(); await c.start(); const cdp = await c.page.context().newCDPSession(c.page), ms = 40000, t0 = performance.now(); wander(c, ms).catch(() => {});
  const send = (type, x, y, down) => cdp.send('Input.dispatchMouseEvent', { type, x: c.box.x + x * c.box.k, y: c.box.y + y * c.box.k, button: type === 'mouseMoved' ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: 1, pointerType: 'pen' });
  while (performance.now() - t0 < ms && !c.voidAt && c.last.state !== 'over' && !(c.last.hits >= 10 && !c.guarded)) {
    const h = c.last, near = (p) => Math.hypot(p[0] - h.x, p[1] - h.y), v = ((await screenBlobs(c)) || []).sort((a, b) => near(a) - near(b)); if (!v.length) { await sleep(20); continue; }
    await sleep(delay + Math.random() * delay * 0.4); const [x, y] = [v[0][0] + g() * noise, v[0][1] + g() * noise];
    await send('mouseMoved', x, y, false); await sleep(delay ? 300 : 0); await send('mousePressed', x, y, true); await sleep(90); await send('mouseReleased', x, y, false); await sleep(60 + Math.random() * 60);
  }
};
export default [
  { id: 'e-pen-fast', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 펜 입력으로 위장한 즉시 조준봇', ctl: 'bare', goal: goal.aim(), run: penBot(0, 0) },
  { id: 'e-pen-human', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 펜 입력 위장 + 사람 반응속도', ctl: 'bare', goal: goal.aim(), run: penBot(220, 4) },
];
