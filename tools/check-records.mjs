// 사람 시험판에서 저장한 기록을 지금 버전의 탐지기로 다시 판정한다: npm run check -- human-test.json [...]
import { readFileSync } from 'node:fs'; import { replay, evidence as judge } from '../src/guard/record.js';
let n = 0, bad = 0, soft = 0; for (const f of process.argv.slice(2)) for (const r of JSON.parse(readFileSync(f, 'utf8'))) {
  let j; try { j = judge(replay(r).b); } catch (e) { console.log(f, '읽을 수 없는 기록', e.message); continue; }
  n++; if (j.verdict) bad++; else if (j.soft) soft++; console.log(`${f} #${n} ${(r.ticks / 60).toFixed(0)}초  ${j.verdict ? '봇으로 오인: ' + j.verdict : j.soft ? '확인 불가' : '사람'}  움직임 ${j.shapePeak}/16 (이동 ${j.moves}번)  반사신경 ${j.reflex}/6  사격 ${j.shots}`);
}
console.log(`합계 ${n}판: 봇으로 오인 ${bad}, 확인 불가 ${soft}`);
