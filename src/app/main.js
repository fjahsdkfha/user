/* global __GUARD__, __KEY__, __AUTH_SRC__, __AUTH_HASH__ */
// 메인 스레드: 신뢰하지 않는 구역. 입력을 서명해 보내고 HUD 를 표시할 뿐, 현재 게임 상태를 갖고 있지 않다.
import { mac, macEq } from '../guard/mac.js';
import { firstHook, mainNatives } from '../guard/natives.js';
import { Auditor } from '../guard/audit.js';
import { AudioClock, DriftMeter } from '../guard/clock.js';
import { verify } from '../guard/record.js';
import { pack } from '../sim/core.js';
import { W, H } from '../sim/map.js';
(() => {
  const G = __GUARD__, KEY = __KEY__, $ = (id) => document.getElementById(id);
  const now = performance.now.bind(performance), on = EventTarget.prototype.addEventListener, later = setTimeout.bind(window);
  const typeOf = Object.getOwnPropertyDescriptor(Event.prototype, 'type').get;
  const real = (e) => { try { typeOf.call(e); return e.isTrusted === true; } catch { return false; } };
  const hud = $('hud'), label = (id, v) => { $(id).textContent = v; };
  const set = (o) => { for (const k in o) if (k !== 't') hud.dataset[k] = o[k]; render(); };
  const render = () => { const d = hud.dataset; label('hp', d.hp ?? '-'); label('ammo', d.ammo ?? '-'); label('gold', d.gold ?? '-'); label('score', d.score ?? '-'); label('best', d.best ?? 0); label('bank', d.bank ?? 0); label('state', { ready: '화면을 누르면 시작', run: '진행 중', over: '종료. 누르면 다시 시작', void: '무효: ' + d.reason }[d.state] ?? '준비 중'); };
  const dead = () => hud.dataset.state === 'void';
  let stop = () => {}; const voided = (reason) => { if (dead()) return; set({ state: 'void', reason }); stop(); };
  if (G) { const h = firstHook(mainNatives()); if (h) return voided('main-hook:' + h); }

  // ── 화면과 워커 ──
  const stage = $('stage'), root = stage.attachShadow({ mode: G ? 'closed' : 'open' });
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; canvas.style.cssText = 'width:100%;display:block;cursor:crosshair;border-radius:10px';
  root.appendChild(canvas);
  if (!canvas.transferControlToOffscreen) return voided('지원하지 않는 브라우저입니다. 최신 브라우저로 열어 주세요');
  const off = canvas.transferControlToOffscreen();
  const worker = new Worker(URL.createObjectURL(new Blob([__AUTH_SRC__], { type: 'text/javascript' }))), post = Worker.prototype.postMessage.bind(worker);
  const nonce = [...crypto.getRandomValues(new Int32Array(2))];
  const load = () => { try { return JSON.parse(localStorage.getItem('runs')) || []; } catch { return []; } };
  const store = (r) => { try { localStorage.setItem('runs', JSON.stringify([...load(), r].slice(-20))); } catch { /* 저장이 막힌 환경 */ } };
  const audit = new Auditor(), clock = new AudioClock(); let line = new DriftMeter();
  let key = null, recKey = null, seq = 0, keys = {}, fire = 0, cx = 0, cy = 0, quiet = 0, touch = 0, direct = 0, stickMove = null, stickAim = null, audio = null;
  const audited = () => { if (G && audit.bad) voided(audit.bad); return dead(); };
  stop = () => { try { say(1, 3); } catch {} canvas.style.filter = 'grayscale(1) brightness(.5)'; };
  const say = (type, payload) => { if (G && !key) return; const w = [type, ++seq, payload | 0, Math.round(now() * 8) | 0]; if (G) audit.sent(seq, type, payload | 0); post({ w, m: G ? mac(key, w) : 0 }); };
  const axis = (a, b, s) => (s ? Math.sign(Math.abs(s) > 0.38 ? s : 0) : (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0));
  const input = () => say(0, pack(axis('KeyD', 'KeyA', stickMove?.x), axis('KeyS', 'KeyW', stickMove?.y), cx, cy, fire, touch));
  worker.onmessage = (e) => {
    const d = e.data; if (dead()) return;
    if (d.t === 'ready') {
      if (G) { recKey = mac(KEY, __AUTH_HASH__); key = mac(recKey, [...nonce, ...d.nonce]); if (!macEq(d.m, mac(key, [1, 2, 3]))) { worker.terminate(); return voided('worker-tamper'); } }
      set({ state: 'ready', best: d.best, bank: d.gold, rejected: d.bad.length });
    } else if (d.t === 'hud') { quiet = 0; if (G) audit.hud(d); if (!audited()) { set({ ...d, state: 'run' }); if (touch) aimStick(); } }
    else if (d.t === 'reveal') { audit.reveal(d); audited(); }
    else if (d.t === 'void') voided(d.reason);
    else if (d.t === 'over') {
      // 저장 전에 메인이 직접 전체를 다시 플레이해 보고, 화면에 표시된 최종 수치와 비교한다
      if (G) { const v = verify(recKey, d.record); if (v.bad || ['tick', 'hp', 'score', 'gold', 'ammo'].some((k) => v[k] !== d.sum[k]) || +hud.dataset.score > v.score) return voided('audit-record'); }
      set({ state: 'over' }); store(d.record);
    } else if (d.t === 'saves') set({ best: d.best, bank: d.gold, rejected: d.bad.length });
  };
  worker.onerror = () => voided('worker-error');
  post({ t: 'boot', canvas: off, nonce, saves: load() }, [off]);

  // ── 입력 ──
  const listenAudio = () => { // 무음 오디오를 틀어 사운드카드 시계를 읽는다. 장치가 없거나 막혀 있으면 조용히 건너뛴다
    if (!G || audio || !self.AudioContext) return;
    try { audio = new AudioContext(); const g = audio.createGain(), o = audio.createOscillator(); g.gain.value = 0; o.connect(g).connect(audio.destination); o.start(); audio.resume().catch(() => {}); } catch { audio = null; }
  };
  const start = () => { const s = hud.dataset.state; if (s === 'ready' || s === 'over') { listenAudio(); hud.dataset.state = 'run'; quiet = 0; if (G) audit.begin(seq); say(5, 0); } };
  const listen = (t, type, f, o) => on.call(t, type, (e) => { if (!G || real(e)) f(e); }, o);
  const aim = (e) => { const r = canvas.getBoundingClientRect(); touch = direct; cx = Math.max(0, Math.min(W - 1, Math.round(((e.clientX - r.left) / r.width) * W))); cy = Math.max(0, Math.min(H - 1, Math.round(((e.clientY - r.top) / r.height) * H))); };
  const release = () => { keys = {}; fire = 0; stickMove = stickAim = null; };
  // 펜과 손가락은 화면을 바로 찍으므로 커서가 순간이동한다. 봇으로 오인하지 않도록 터치 규칙(회전 속도 제한)을 적용한다
  const pointer = (e) => { direct = e.pointerType === 'pen' || e.pointerType === 'touch' ? 1 : 0; if (e.pointerType === 'touch') document.body.classList.add('touch'); };
  listen(window, 'pointermove', pointer); listen(window, 'pointerdown', pointer);
  listen(window, 'mousemove', (e) => { aim(e); input(); });
  listen(window, 'mousedown', (e) => { if (e.button) return; aim(e); if (e.target.id === 'stage') { start(); fire = 1; input(); } });
  listen(window, 'mouseup', () => { fire = 0; input(); });
  listen(window, 'keydown', (e) => { if (e.code === 'Enter') return start(); if (e.code === 'KeyQ') return say(4, 0); if (!e.repeat) { keys[e.code] = 1; input(); } });
  listen(window, 'keyup', (e) => { keys[e.code] = 0; input(); });
  listen(window, 'blur', () => { release(); input(); });
  listen(document, 'visibilitychange', () => { release(); clock.reset(); line = new DriftMeter(); say(document.hidden ? 2 : 3, 0); });
  // 터치: 왼쪽 스틱 이동, 오른쪽 스틱 조준+발사. 회전 속도 제한은 시뮬레이션 규칙(aimOf)이 강제한다
  const aimStick = () => {
    if (!stickAim) return; const x = +hud.dataset.x, y = +hud.dataset.y, dx = stickAim.x, dy = stickAim.y; if (!(x > 0)) return;
    let r = 220; if (dx > 0) r = Math.min(r, (W - 1 - x) / dx); if (dx < 0) r = Math.min(r, -x / dx); if (dy > 0) r = Math.min(r, (H - 1 - y) / dy); if (dy < 0) r = Math.min(r, -y / dy);
    cx = Math.round(x + dx * r); cy = Math.round(y + dy * r); touch = 1; input();
  };
  const stick = (id, change) => {
    const pad = $(id), knob = pad.firstElementChild; let finger = null;
    const move = (t) => { const b = pad.getBoundingClientRect(); let x = (t.clientX - b.left) / b.width * 2 - 1, y = (t.clientY - b.top) / b.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; knob.style.transform = `translate(${x * 60}%,${y * 60}%)`; change(x, y); };
    const mine = (e) => { for (const t of e.changedTouches) if (t.identifier === finger) return t; return null; };
    listen(pad, 'touchstart', (e) => { e.preventDefault(); start(); if (finger === null) { finger = e.changedTouches[0].identifier; move(e.changedTouches[0]); } }, { passive: false });
    listen(pad, 'touchmove', (e) => { e.preventDefault(); const t = mine(e); if (t) move(t); }, { passive: false });
    for (const k of ['touchend', 'touchcancel']) listen(pad, k, (e) => { if (mine(e)) { finger = null; knob.style.transform = ''; change(null); } });
  };
  stick('padMove', (x, y) => { stickMove = x === null ? null : { x, y }; input(); });
  stick('padAim', (x, y) => { const l = x === null ? 0 : Math.hypot(x, y); if (l > 0.25) { stickAim = { x: x / l, y: y / l }; fire = 1; aimStick(); } else { stickAim = null; fire = 0; input(); } });
  listen($('end'), 'click', () => say(4, 0));

  // ── 주기 점검 ──
  const beat = () => { input();
    const tl = document.timeline?.currentTime; if (G && hud.dataset.state === 'run' && !document.hidden && typeof tl === 'number' && line.add(now(), tl)) voided('clock-timeline');
    if (audio && audio.state === 'running' && hud.dataset.state === 'run' && clock.add(now(), audio.currentTime * 1000)) voided('audio-clock'); later(beat, 100); }; beat();
  if (G) { const chk = () => {
    const h = firstHook(mainNatives()); if (h) { say(1, 1); return voided('main-hook:' + h); }
    if (hud.dataset.state === 'run' && !document.hidden && ++quiet > 5) return voided('audit-silent');
    later(chk, 1000);
  }; later(chk, 1000); }
})();
