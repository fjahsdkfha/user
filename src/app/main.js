/* global __GUARD__, __KEY__, __AUTH_SRC__, __AUTH_HASH__ */
// 메인 스레드: 신뢰하지 않는 구역. 입력을 서명해 보내고 HUD 를 표시할 뿐, 게임 상태를 갖고 있지 않다.
import { mac, macEq } from '../guard/mac.js';
import { firstHook, mainNatives } from '../guard/natives.js';
import { Auditor } from '../guard/audit.js';
import { verify } from '../guard/record.js';
import { W, H } from '../sim/map.js';
(() => {
  const G = __GUARD__, KEY = __KEY__;
  const now = performance.now.bind(performance), on = EventTarget.prototype.addEventListener, later = setTimeout.bind(window);
  const typeOf = Object.getOwnPropertyDescriptor(Event.prototype, 'type').get;
  const real = (e) => { try { typeOf.call(e); return e.isTrusted === true; } catch { return false; } };
  const hud = document.getElementById('hud'), set = (o) => { for (const k in o) if (k !== 't') hud.dataset[k] = o[k]; render(); };
  const label = (id, v) => { document.getElementById(id).textContent = v; };
  const render = () => { const d = hud.dataset; label('hp', d.hp ?? '-'); label('ammo', d.ammo ?? '-'); label('gold', d.gold ?? '-'); label('score', d.score ?? '-'); label('best', d.best ?? 0); label('bank', d.bank ?? 0); label('state', { ready: '클릭 또는 Enter 로 시작', run: '진행 중', over: '종료', void: '무효: ' + d.reason }[d.state] ?? '준비 중'); };
  let stop = () => {}; const voided = (reason) => { set({ state: 'void', reason }); stop(); };
  // file:// 에서는 워커가 자기 소스를 읽을 수 없어 무결성 검사가 불가능하다
  if (G && location.protocol === 'file:') return voided('파일로 직접 열 수 없습니다. npm run serve 로 실행하세요');
  if (G) { const h = firstHook(mainNatives()); if (h) return voided('main-hook:' + h); }

  const root = document.getElementById('stage').attachShadow({ mode: G ? 'closed' : 'open' });
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; canvas.style.cssText = 'width:100%;display:block;cursor:crosshair;border-radius:10px';
  root.appendChild(canvas);
  const off = canvas.transferControlToOffscreen();
  const url = URL.createObjectURL(new Blob([__AUTH_SRC__], { type: 'text/javascript' }));
  const worker = new Worker(url), post = Worker.prototype.postMessage.bind(worker);
  const nonce = [...crypto.getRandomValues(new Int32Array(2))];
  const load = () => { try { return JSON.parse(localStorage.getItem('runs')) || []; } catch { return []; } };
  const audit = new Auditor(); let key = null, recKey = null, seq = 0, keys = {}, fire = 0, cx = 0, cy = 0, quiet = 0;
  const dead = () => hud.dataset.state === 'void', audited = () => { if (G && audit.bad && !dead()) { voided(audit.bad); return true; } return dead(); };
  stop = () => { try { say(1, 3); } catch {} canvas.style.filter = 'grayscale(1) brightness(.5)'; };
  const say = (type, payload) => { if (G && !key) return; const w = [type, ++seq, payload | 0, Math.round(now() * 8) | 0]; if (G) audit.sent(seq, type, payload | 0); post({ w, m: G ? mac(key, w) : 0 }); };
  const input = () => say(0, ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + 1) | (((keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) + 1) << 2) | (fire << 4) | (cx << 5) | (cy << 16));
  worker.onmessage = (e) => {
    const d = e.data; if (dead()) return;
    if (d.t === 'ready') {
      if (G) { recKey = mac(KEY, __AUTH_HASH__); key = mac(recKey, [...nonce, ...d.nonce]); if (!macEq(d.m, mac(key, [1, 2, 3]))) { worker.terminate(); return voided('worker-tamper'); } }
      set({ state: 'ready', best: d.best, bank: d.gold, rejected: d.bad.length }); URL.revokeObjectURL(url);
    } else if (d.t === 'hud') { quiet = 0; if (G) audit.hud(d); if (!audited()) set({ ...d, state: 'run' }); }
    else if (d.t === 'reveal') { audit.reveal(d); audited(); }
    else if (d.t === 'void') voided(d.reason);
    else if (d.t === 'over') {
      // 저장 전에 메인이 직접 전체를 다시 플레이해 보고, 화면에 표시된 최종 수치와 비교한다
      if (G) { const v = verify(recKey, d.record); if (v.bad || ['tick', 'hp', 'score', 'gold', 'ammo'].some((k) => v[k] !== d.sum[k]) || +hud.dataset.score > v.score) return voided('audit-record'); }
      set({ state: 'over' }); const r = load(); r.push(d.record); localStorage.setItem('runs', JSON.stringify(r.slice(-20))); }
    else if (d.t === 'saves') set({ best: d.best, bank: d.gold, rejected: d.bad.length });
  };
  worker.onerror = () => voided('worker-error');
  post({ t: 'boot', canvas: off, nonce, saves: load() }, [off]);

  const start = () => { if (hud.dataset.state === 'ready' || hud.dataset.state === 'over') { hud.dataset.state = 'run'; quiet = 0; if (G) audit.begin(seq); say(5, 0); } };
  const listen = (t, type, f) => on.call(t, type, (e) => { if (!G || real(e)) f(e); });
  const aim = (e) => { const r = canvas.getBoundingClientRect(); cx = Math.max(0, Math.min(W - 1, Math.round(((e.clientX - r.left) / r.width) * W))); cy = Math.max(0, Math.min(H - 1, Math.round(((e.clientY - r.top) / r.height) * H))); };
  listen(window, 'mousemove', (e) => { aim(e); input(); });
  listen(window, 'mousedown', (e) => { if (e.button) return; aim(e); if (e.target.id === 'stage') { start(); fire = 1; input(); } });
  listen(window, 'mouseup', () => { fire = 0; input(); });
  listen(window, 'keydown', (e) => { if (e.code === 'Enter') return start(); if (e.code === 'KeyQ') return say(4, 0); if (!e.repeat) { keys[e.code] = 1; input(); } });
  listen(window, 'keyup', (e) => { keys[e.code] = 0; input(); });
  listen(window, 'blur', () => { keys = {}; fire = 0; input(); });
  listen(document, 'visibilitychange', () => { keys = {}; fire = 0; say(document.hidden ? 2 : 3, 0); });
  const beat = () => { input(); later(beat, 100); }; beat();
  if (G) { const chk = () => {
    const h = firstHook(mainNatives()); if (h) { say(1, 1); return voided('main-hook:' + h); }
    if (hud.dataset.state === 'run' && !document.hidden && ++quiet > 5) return voided('audit-silent');
    later(chk, 1000);
  }; later(chk, 1000); }
})();
