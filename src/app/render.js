import { W, H, TILE, COLS, ROWS, FP, solid, lamps, isSolidPx } from '../sim/map.js';
import { S, E0, EN, ES, P0, PN, PS, ENEMY_R, PLAYER_R, SIGHT, enemyVisible, los, sinA, cosA } from '../sim/core.js';
const ENEMY = '#ff4a4a', RAYS = 240;
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };

/** fog=true 이면 시야 밖은 불투명 안개로 덮는다. ghostList 는 안개 밑에 먼저 그려진다. */
export function draw(g, s, { ghostList = [], dummyList = null, showAll = false, shot = 0, message = null }) {
  const px = s.get(S.X) / FP, py = s.get(S.Y) / FP;
  g.globalAlpha = 1; g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H);
  for (const [x, y] of ghostList) disc(g, x, y, ENEMY_R, ENEMY);
  // 시야 다각형 = 바닥. 그 밖은 안개
  g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H);
  g.save(); g.beginPath();
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * 6.28319, c = Math.cos(a), n = Math.sin(a); let d = 0;
    while (d < SIGHT && !isSolidPx(px + c * d, py + n * d)) d += 7;
    g.lineTo(px + c * d, py + n * d);
  }
  g.closePath(); g.fillStyle = '#1c2432'; g.fill(); g.clip();
  g.strokeStyle = '#232d3f'; g.lineWidth = 1; g.beginPath();
  for (let c = 0; c <= COLS; c++) { g.moveTo(c * TILE, 0); g.lineTo(c * TILE, H); }
  for (let r = 0; r <= ROWS; r++) { g.moveTo(0, r * TILE); g.lineTo(W, r * TILE); }
  g.stroke();
  for (let p = 0; p < PN; p++) {
    const b = P0 + p * PS; if (s.get(b + 3) > 0 || !s.get(b)) continue;
    disc(g, s.get(b) / FP, s.get(b + 1) / FP, 7, ['#5aa9ff', '#ffd166', '#5fe08a'][s.get(b + 2)]);
  }
  g.restore();
  for (let i = 0; i < solid.length; i++) if (solid[i]) { g.fillStyle = '#39465c'; g.fillRect((i % COLS) * TILE, ((i / COLS) | 0) * TILE, TILE, TILE); }
  for (const [x, y] of lamps) disc(g, x, y, 5, ENEMY);
  for (let e = 0; e < EN; e++) {
    const b = E0 + e * ES; if (s.get(b + 2) <= 0 || !s.get(b) || !(showAll || enemyVisible(s, e))) continue;
    const x = s.get(b) / FP, y = s.get(b + 1) / FP;
    disc(g, x, y, ENEMY_R, ENEMY); g.fillStyle = '#fff'; g.fillRect(x - 9, y - 19, 6 * s.get(b + 2), 3);
    if (dummyList) { const d = Math.hypot(px - x, py - y) || 1, ux = (px - x) / d, uy = (py - y) / d; for (const k of [-1, 1]) disc(g, x + ux * 5 - uy * 4.5 * k, y + uy * 5 + ux * 4.5 * k, 2.4, '#fff'); } // 플레이어를 보는 두 눈
  }
  for (const [x, y, hp] of dummyList || []) if ((x - px) ** 2 + (y - py) ** 2 < SIGHT * SIGHT && los(px, py, x, y)) {
    disc(g, x, y, ENEMY_R, ENEMY); g.fillStyle = '#fff'; g.fillRect(x - 9, y - 19, 6 * hp, 3);
    g.strokeStyle = '#5a1414'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke();
  }
  const aim = s.get(S.AIM), cx = cosA(aim) / 16384, sy = sinA(aim) / 16384;
  if (shot > 0) { let d = 0; while (d < SIGHT * 1.2 && !isSolidPx(px + cx * d, py + sy * d)) d += 5; g.globalAlpha = shot / 5; g.strokeStyle = '#ffe9a8'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + cx * d, py + sy * d); g.stroke(); g.globalAlpha = 1; }
  disc(g, px, py, PLAYER_R, '#e8eefc'); g.strokeStyle = '#e8eefc'; g.lineWidth = 4; g.beginPath(); g.moveTo(px, py); g.lineTo(px + cx * 18, py + sy * 18); g.stroke();
  if (message) {
    g.fillStyle = 'rgba(8,10,15,.86)'; g.fillRect(0, H / 2 - 80, W, 160); g.textAlign = 'center';
    g.fillStyle = message.bad ? '#ff8080' : '#e8eefc'; g.font = 'bold 34px system-ui, sans-serif'; g.fillText(message.title, W / 2, H / 2 - 8);
    g.fillStyle = '#a9b6cf'; g.font = '18px system-ui, sans-serif'; g.fillText(message.sub, W / 2, H / 2 + 32);
  }
}
