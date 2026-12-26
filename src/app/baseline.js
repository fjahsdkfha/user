// 대조군: 흔한 방식으로 만든 무방비 게임. 상태가 전역에 있고 저장도 평문이다.
import * as core from '../sim/core.js';
import * as map from '../sim/map.js';
import { draw } from './render.js';
const { S, FP, TICK_MS, init, step, summary, pack } = core;
class Obj { constructor() { for (let i = 0; i < core.SIZE; i++) this['f' + i] = 0; } get(i) { return this['f' + i]; } set(i, v) { this['f' + i] = v; } }
const NAMES = { hp: S.HP, ammo: S.AMMO, gold: S.GOLD, score: S.SCORE, x: S.X, y: S.Y };
const player = { hp: 0, ammo: 0, gold: 0, score: 0, x: 0, y: 0 };
const s = new Obj();
// 게임 필드를 흔한 player.hp 형태로 노출
const get0 = s.get.bind(s), set0 = s.set.bind(s), byIdx = Object.fromEntries(Object.entries(NAMES).map(([k, i]) => [i, k]));
s.get = (i) => (i in byIdx ? player[byIdx[i]] : get0(i)); s.set = (i, v) => { if (i in byIdx) player[byIdx[i]] = v; else set0(i, v); };
const stage = document.getElementById('stage'), canvas = document.createElement('canvas'); canvas.width = map.W; canvas.height = map.H; canvas.style.cssText = 'width:100%;display:block'; stage.appendChild(canvas);
const g = canvas.getContext('2d'), hud = document.getElementById('hud');
const game = (window.game = { player, map, state: 'ready', enemies: () => Array.from({ length: core.EN }, (_, e) => ({ x: s.get(core.E0 + e * core.ES) / FP, y: s.get(core.E0 + e * core.ES + 1) / FP, hp: s.get(core.E0 + e * core.ES + 2) })), addScore: (n) => (player.score += n), seed: 0, input: { mx: 0, my: 0, cx: 0, cy: 0, fire: 0 } });
const save = () => JSON.parse(localStorage.getItem('save') || '{"best":0,"gold":0}');
const start = () => { game.seed = (Math.random() * 2 ** 31) | 0; init(s, game.seed); game.state = 'run'; last = Date.now(); };
const end = () => { if (game.state !== 'run') return; game.state = 'over'; const v = save(); localStorage.setItem('save', JSON.stringify({ best: Math.max(v.best, player.score), gold: v.gold + player.gold })); };
let last = Date.now(), acc = 0, keys = {};
function frame() {
  const n = Date.now(); acc += n - last; last = n;
  if (game.state === 'run') while (acc >= TICK_MS && game.state === 'run') {
    acc -= TICK_MS; const i = game.input;
    i.mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); i.my = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    step(s, pack(i.mx, i.my, Math.max(0, Math.min(map.W - 1, Math.round(i.cx))), Math.max(0, Math.min(map.H - 1, Math.round(i.cy))), i.fire)); if (s.get(S.OVER)) end();
  } else acc = 0;
  if (game.state !== 'ready') draw(g, s, { ghostList: game.enemies().filter((e) => e.hp > 0).map((e) => [e.x, e.y]) }); // 흔한 실수: 안개로 덮기 전에 적을 모두 그린다
  Object.assign(hud.dataset, summary(s), { state: game.state, best: save().best, bank: save().gold });
  for (const k of ['hp', 'ammo', 'gold', 'score']) document.getElementById(k).textContent = player[k]; document.getElementById('best').textContent = save().best; document.getElementById('bank').textContent = save().gold; document.getElementById('state').textContent = game.state;
  requestAnimationFrame(frame);
}
const aim = (e) => { const r = canvas.getBoundingClientRect(); game.input.cx = ((e.clientX - r.left) / r.width) * map.W; game.input.cy = ((e.clientY - r.top) / r.height) * map.H; };
addEventListener('mousemove', aim); addEventListener('mousedown', (e) => { aim(e); if (game.state !== 'run') start(); game.input.fire = 1; }); addEventListener('mouseup', () => (game.input.fire = 0));
addEventListener('keydown', (e) => { if (e.code === 'Enter' && game.state !== 'run') start(); if (e.code === 'KeyQ') end(); keys[e.code] = 1; }); addEventListener('keyup', (e) => (keys[e.code] = 0));
frame();
document.getElementById('end').onclick = end;
