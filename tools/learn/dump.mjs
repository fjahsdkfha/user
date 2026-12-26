// 특징 추출: node tools/learn/dump.mjs <office|legit|cheaters|mc|bot|game|log> <대상> <출력.bin> [끝|폴더]   → Float32 [판, 특징…]
// 대부분의 판에 "신호가 고르지 않게 끊기거나 잠깐 멈추는" 현상을 섞는다(느린 화면, 렉, 화면 캡처). 사람과 봇에 똑같이 섞으므로
// 끊김 자체가 봇의 증거가 되지 않고, 화면이 느린 진짜 사람을 봇으로 착각하는지도 함께 시험된다.
import { writeFileSync, readFileSync, readdirSync } from 'node:fs'; import { Moves, NF } from '../../src/guard/moves.js'; import { cursor } from './bots.mjs'; import { lcg } from '../../tests/players.mjs';
const [, , kind, who, out, end] = process.argv, rows = []; let run = 0; const h = [...(kind + who)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), mix = lcg(h);
/** 한 판의 커서열을 넣는다. hz: 60 이면 2틱마다, 30 이면 매번 */
const add = (seq, hz = 60, clean = false) => {
  const m = new Moves((f) => rows.push(run, ...f)), p = clean || mix() < 0.35 ? 1 : 0.2 + 0.8 * mix(), q = hz === 60 ? p : 1 - (1 - p) ** 2, st = clean || mix() < 0.4 ? 0 : mix() * 0.06 * (60 / hz); let c = null, i = 0, stall = 0;
  for (const v of seq) { if (stall > 0) stall--; else { if (!c || q === 1 || mix() < q) c = v; if (st && mix() < st) stall = 1 + ((mix() * (hz === 60 ? 6 : 3)) | 0); } if (hz === 30 || i % 2 === 0) m.push(Math.round(c[0]), Math.round(c[1])); i++; } run++;
};
const f32 = (p) => { const b = readFileSync(p), a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; }, cut = (T) => { for (let o = 0; o + 1200 < T.length; o += 5400) add(T.slice(o, o + 5400)); };
const { curX, curY } = await import('../../src/sim/core.js'), unrle = function* (L) { for (let k = 0; k < L.length; k += 2) for (let n = L[k + 1]; n > 0; n--) yield [curX(L[k]), curY(L[k])]; };
if (kind === 'office') { const { sessions } = await import('../../tests/human-data.mjs'); for (const d of ['training_files', 'test_files']) for (const s of sessions(who, d)) cut(s.ticks); }
else if (kind === 'mc') for (const f of readdirSync(end).filter((q) => q.endsWith('-' + who + '.f32'))) cut(f32(end + '/' + f));
else if (kind === 'log') for (const f of readdirSync(end).filter((x) => x.startsWith(who))) add(unrle(JSON.parse(readFileSync(end + '/' + f)).rle), 60, true);
else if (kind === 'bot') { let traces = null; if (who === '사람재생') { const { sessions } = await import('../../tests/human-data.mjs'); traces = []; for (const s of sessions('user7')) { const m = new Moves(() => {}), e = m._end; m._end = function () { const q = this._s?.map((v) => [v[0], v[1]]); if (q && q.length > 3 && Math.hypot(q.reduce((a, v) => a + v[0], 0), q.reduce((a, v) => a + v[1], 0)) > 60) traces.push(q); e.call(this); }; for (let i = 0; i < s.ticks.length; i += 2) m.push(s.ticks[i][0], s.ticks[i][1]); } }
  for (let k = 0; k < +end; k++) add(cursor(who, 9001 + k * 7, 40, traces)); }
else if (kind === 'game') { // 게임 안에서 실제로 적을 쫓는 봇 + 캡처 지연
  const { play, human, jerkBot, aimbot } = await import('../../tests/players.mjs'); const lag = (bot, d) => (r) => { const b = bot(r), q = []; return (s) => { q.push(b(s)); if (q.length > d + 1) q.shift(); return q[0]; }; };
  for (let k = 0; k < +end; k++) { const q = lcg(k * 31 + 5), bot = who === '시그마로그' ? (r) => human(r, { react: 9 + q() * 16, sd: 2 + q() * 9, move: 7 + q() * 17, spray: q() * 0.5 }) : who === '최소저크' ? (r) => jerkBot(r, { react: 8 + q() * 14, sd: 1 + q() * 7, move: 6 + q() * 16 }) : (r) => aimbot(r, { noise: q() * 8, delay: q() * 18, smooth: 0.08 + q() * 0.5 }); add(unrle(play(70001 + k * 13, lag(bot, (q() * 6) | 0), 5400).log.rle)); } }
else { const { players, ENG, T, V } = await import('../../tests/gamer-data.mjs'), r = lcg(+who + 5); for (const { a } of players(kind, +who, +end)) { const k = 10 + r() * 30, seq = []; let x = 9999, y = 9999; for (let e = 0; e < ENG; e++) { for (let t = 0; t < T; t++) { const i = (e * T + t) * V; x += a[i] * k; y += a[i + 1] * k; seq.push([x, y]); } for (let q = 0; q < 4; q++) seq.push([x, y]); } add(seq, 30); } }
writeFileSync(out, Buffer.from(new Float32Array(rows).buffer)); console.log(kind, who, '판', run, '이동', rows.length / (NF + 1));
