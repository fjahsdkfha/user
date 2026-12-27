/* global __ONLINE__, __GUARD__, __KEY__, __AUTH_SRC__, __AUTH_HASH__ */
// 메인 스레드: 신뢰하지 않는 구역. 입력을 서명해 보내고 HUD 를 표시할 뿐, 현재 게임 상태를 갖고 있지 않다.
import { mac, macEq } from '../guard/mac.js';
import { firstHook, mainNatives } from '../guard/natives.js';
import { Auditor } from '../guard/audit.js';
import { AudioClock, DriftMeter } from '../guard/clock.js';
import { verify } from '../guard/record.js';
import { pack } from '../sim/core.js';
import { W, H } from '../sim/map.js';
(() => {
  const O = __ONLINE__, G = __GUARD__, KEY = __KEY__, SLOT = __TEST__ ? 'humanTest' : 'runs', $ = (id) => document.getElementById(id);
  const now = performance.now.bind(performance), on = EventTarget.prototype.addEventListener, later = setTimeout.bind(window);
  const typeOf = Object.getOwnPropertyDescriptor(Event.prototype, 'type').get;
  const real = (e) => { try { typeOf.call(e); return e.isTrusted === true; } catch { return false; } };
  const hud = $('hud'), label = (id, v) => { $(id).textContent = v; };
  const set = (o) => { for (const k in o) if (k !== 't') hud.dataset[k] = o[k]; render(); };
  const render = () => { const d = hud.dataset; label('hp', d.hp ?? '-'); label('ammo', d.ammo ?? '-'); label('gold', d.gold ?? '-'); label('score', d.score ?? '-'); label('best', d.best ?? 0); label('bank', d.bank ?? 0); label('state', { ready: '화면을 누르면 시작', run: d.mode === 'practice' ? '연습 모드 (이 판은 기록 안 됨)' : '진행 중', over: (d.note ? d.note + '. ' : '종료. ') + '누르면 다시 시작', void: '무효: ' + d.reason, lost: '연결 끊김: ' + d.reason }[d.state] ?? '준비 중'); };
  const dead = () => hud.dataset.state === 'void' || hud.dataset.state === 'lost';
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
  const load = () => { if (O) return []; try { return JSON.parse(localStorage.getItem(SLOT)) || []; } catch { return []; } };
  const store = (r) => { try { localStorage.setItem(SLOT, JSON.stringify([...load(), r].slice(__TEST__ ? -100 : -20))); } catch { /* 저장이 막힌 환경 */ } };
  const audit = O ? { sent() {}, begin() {}, hud() {}, bad: null } : new Auditor(), clock = new AudioClock(); let line = new DriftMeter();
  let key = null, recKey = null, seq = 0, keys = {}, fire = 0, cx = 0, cy = 0, quiet = 0, touch = 0, direct = 0, stickMove = null, stickAim = null, audio = null, device = false, tapped = 0;
  const audited = () => { if (G && audit.bad) voided(audit.bad); return dead(); };
  stop = () => { try { say(1, 3); } catch {} canvas.style.filter = 'grayscale(1) brightness(.5)'; };
  const say = (type, payload) => { if (G && !key) return; const w = [type, ++seq, payload | 0, Math.round(now() * 8) | 0]; if (G) audit.sent(seq, type, payload | 0); post({ w, m: G ? mac(key, w) : 0 }); };
  const axis = (a, b, s) => (s ? Math.sign(Math.abs(s) > 0.38 ? s : 0) : (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0));
  const input = () => { if (direct && fire && !stickAim) tapped++; say(0, pack(axis('KeyD', 'KeyA', stickMove?.x), axis('KeyS', 'KeyW', stickMove?.y), cx, cy, fire, touch)); };
  worker.onmessage = (e) => {
    const d = e.data; if (dead()) return;
    if (d.t === 'ready') {
      if (G) { recKey = mac(KEY, __AUTH_HASH__); key = mac(recKey, [...nonce, ...d.nonce]); if (!macEq(d.m, mac(key, [1, 2, 3]))) { worker.terminate(); return voided('worker-tamper'); } }
      set({ state: 'ready', best: d.best, bank: d.gold, rejected: d.bad.length });
    } else if (d.t === 'hud') { quiet = 0; if (G) audit.hud(d); if (!audited()) { set({ ...d, state: 'run' }); if (touch) aimStick(); } }
    else if (!O && d.t === 'reveal') { audit.reveal(d); audited(); }
    else if (d.t === 'void') voided(d.reason);
    else if (O && d.t === 'lost') { set({ state: 'lost', reason: d.reason }); canvas.style.filter = 'grayscale(1) brightness(.5)'; }
    else if (O && d.t === 'over') { set({ state: 'over', note: d.note || (d.ok ? '서버가 기록했습니다' : ''), ...(d.best === undefined ? {} : { best: d.best, bank: d.gold }) }); board(); } // 점수와 판정은 서버가 정한다
    else if (!O && d.t === 'over') {
      // 저장 전에 메인이 직접 전체를 다시 플레이해 보고, 화면에 표시된 최종 수치와 비교한다
      if (__TEST__) { const v = verify(recKey, d.record, true), j = v.judge; if (!j) return voided(v.bad); store(d.record); set({ state: 'over', note: `${j.verdict ? '봇으로 오인: ' + j.verdict : j.soft ? '확인 불가: ' + j.soft : '사람으로 판정'} (움직임 ${j.shapePeak}/16, 반사신경 ${j.reflex}/6, 저장된 판 ${load().length})` }); return say(6, 0); }
      if (G) { const v = verify(recKey, d.record); if (v.soft || (!v.bad && !ranked())) return set({ state: 'over', note: (v.soft || (tapped > 15 ? '펜이나 손가락으로 화면을 직접 찍어' : '소리 장치를 확인할 수 없어')) + ' 기록하지 않았습니다' }); if (v.bad || ['tick', 'hp', 'score', 'gold', 'ammo'].some((k) => v[k] !== d.sum[k]) || +hud.dataset.score > v.score) return voided('audit-record'); }
      set({ state: 'over', note: '' }); store(d.record); say(6, 0);
    } else if (!O && d.t === 'saves') set({ best: d.best, bank: d.gold, rejected: d.bad.length });
  };
  worker.onerror = () => voided('worker-error');
  const board = () => O && fetch('/api/board').then((r) => r.json()).then((l) => { const top = (q) => q.slice(0, 3).map((e, i) => `${i + 1}위 ${e.best}`).join(', ') || '아직 없음'; $('board').textContent = `서버 순위: 마우스 ${top(l.mouse)} / 화면 스틱 ${top(l.touch)}`; }).catch(() => {});
  post(O ? { t: 'boot', canvas: off, nonce, launch: document.querySelector('meta[name=launch]').content, ws: location.origin.replace(/^http/, 'ws') + '/play' } : { t: 'boot', canvas: off, nonce, saves: load() }, [off]); board();

  // ── 입력 ──
  const listenAudio = () => { // 무음 오디오를 틀어 사운드카드 시계를 읽는다. 장치가 없거나 막혀 있으면 조용히 건너뛴다
    if (!G || O || audio || !self.AudioContext) return;
    try { audio = new AudioContext(); const g = audio.createGain(), o = audio.createOscillator(); g.gain.value = 0; o.connect(g).connect(audio.destination); o.start(); wake(); } catch { audio = null; }
    // 소리 장치가 없으면 브라우저가 프로세스 시계로 흉내 내므로 시간 조작을 확인할 수 없다 → 연습 모드
    const md = navigator.mediaDevices; if (!Intl.v8BreakIterator) device = true; else md?.enumerateDevices().then((l) => { device = l.some((d) => d.kind === 'audiooutput'); }, () => {}); // 사파리·파이어폭스는 출력 장치를 알려 주지 않는다
  };
  const wake = () => { if (audio?.state === 'suspended') audio.resume().catch(() => {}); };
  // 펜과 손가락은 커서가 원래 순간이동하므로 봇과 구별할 근거가 없다 → 약 1.5초 넘게 그렇게 쏘면 연습 모드. 화면 스틱은 괜찮다
  const ranked = () => !G || O || (device && audio?.state === 'running' && tapped <= 15);
  const start = () => { const s = hud.dataset.state; if (s === 'ready' || s === 'over') { listenAudio(); hud.dataset.state = 'run'; quiet = 0; tapped = 0; if (G) audit.begin(seq); say(5, 0); } };
  const listen = (t, type, f, o) => on.call(t, type, (e) => { if (!G || real(e)) f(e); }, o);
  const aim = (e) => { const r = canvas.getBoundingClientRect(); touch = direct; cx = Math.max(0, Math.min(W - 1, Math.round(((e.clientX - r.left) / r.width) * W))); cy = Math.max(0, Math.min(H - 1, Math.round(((e.clientY - r.top) / r.height) * H))); };
  const release = () => { keys = {}; fire = 0; stickMove = stickAim = null; };
  // 펜과 손가락은 화면을 바로 찍으므로 커서가 순간이동한다. 봇으로 오인하지 않도록 터치 규칙(회전 속도 제한)을 적용한다
  const pointer = (e) => { direct = e.pointerType === 'pen' || e.pointerType === 'touch' ? 1 : 0; if (e.pointerType === 'touch') document.body.classList.add('touch'); };
  listen(window, 'pointermove', pointer); listen(window, 'pointerdown', pointer);
  listen(window, 'mousemove', (e) => { aim(e); input(); });
  listen(window, 'mousedown', (e) => { if (e.button) return; aim(e); if (e.target.id === 'stage') { start(); fire = 1; input(); } });
  listen(window, 'mouseup', () => { fire = 0; input(); wake(); }); listen(window, 'touchend', wake);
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
  if (__TEST__) { document.title = '안개 사격장 (사람 시험판)'; const s = document.createElement('button'); s.id = 'save'; s.textContent = '시험 기록 파일로 저장'; $('help').prepend(s); on.call(s, 'click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(load())], { type: 'application/json' })); a.download = 'human-test.json'; a.click(); }); }

  // ── 주기 점검 ──
  let age = 0; const beat = () => { input(); if (hud.dataset.state === 'run' && ++age % 10 === 0) { const m = ranked() ? 'ranked' : 'practice'; if (hud.dataset.mode !== m) set({ mode: m }); }
    const tl = document.timeline?.currentTime; if (G && hud.dataset.state === 'run' && !document.hidden && typeof tl === 'number' && line.add(now(), tl)) voided('clock-timeline');
    if (audio && audio.state === 'running' && hud.dataset.state === 'run' && clock.add(now(), audio.currentTime * 1000)) voided('audio-clock'); later(beat, 100); }; beat();
  if (G) { const chk = () => {
    const h = firstHook(mainNatives()); if (h) { say(1, 1); return voided('main-hook:' + h); }
    if (hud.dataset.state === 'run' && !document.hidden && !O && ++quiet > 5) return voided('audit-silent');
    later(chk, 1000);
  }; later(chk, 1000); }
})();
