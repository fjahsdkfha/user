// 합성 플레이어 시험: node tests/fp.mjs <종류> <판수> <시드오프셋>
// '손흉내:*' 는 신경운동 모델로 만든 가짜 손이라 봇으로 잡혀야 정상이다(move-shape). 오탐은 진짜 사람 기록(human-fp, gameplay-fp)으로만 잰다.
import { human, jerkBot, masher, aimbot, play } from './players.mjs';
const [, , kind, N, off] = process.argv;
const K = { '손흉내:초보': (r) => human(r, { react: 24, sd: 9, move: 22, spray: 0.5 }), '손흉내:보통': (r) => human(r, {}), '손흉내:고수': (r) => human(r, { react: 12, sd: 4, move: 10 }), '손흉내:프로': (r) => human(r, { react: 10, sd: 3, move: 8, spray: 0.15 }), 난사: masher,
  '봇:최소저크': (r) => jerkBot(r, {}), '봇:순간': (r) => aimbot(r, {}), '봇:오차3px': (r) => aimbot(r, { noise: 3 }), '봇:지연': (r) => aimbot(r, { delay: 15 }), '봇:부드럽게': (r) => aimbot(r, { smooth: 0.3, delay: 10 }), '봇:트리거': (r) => aimbot(r, { mode: 'trigger' }), '봇:월핵': (r) => aimbot(r, { wall: true, delay: 12, smooth: 0.3 }), '봇:사람흉내': (r) => aimbot(r, { noise: 5, delay: 14, smooth: 0.2 }) };
if (kind) { const why = {}; let c = 0; for (let i = 1; i <= +N; i++) { const o = play(i * 104729 + +off, K[kind]); if (o.caught) { c++; why[o.caught] = (why[o.caught] || 0) + 1; } } console.log(JSON.stringify({ kind, n: +N, caught: c, why })); }
