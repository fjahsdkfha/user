// 저장된 판을 지금의 판정기로 다시 본다. 판정기를 새로 학습한 뒤 예전에 통과한 봇을 찾아낼 때 쓴다.
// node server/rejudge.mjs          바뀌는 판만 보여 준다
// node server/rejudge.mjs --apply  순위에서 내린다 (서버를 끈 상태에서)
import { readFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { replay } from '../src/guard/record.js'; import { stateHash } from '../src/sim/core.js'; import { loadJudge } from './judge.js'; import { Store } from './store.js'; import { Recycled } from './recycled.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), sec = path.resolve(process.env.SECRETS_DIR || path.join(root, 'secrets')), file = path.join(path.resolve(process.env.DATA_DIR || path.join(root, 'data')), 'runs.jsonl');
const store = new Store(file, process.env.SERVER_SECRET || readFileSync(path.join(sec, 'server.key'), 'utf8').trim()), { judge } = loadJudge(process.env.JUDGE || path.join(sec, 'judge.json')), seen = new Recycled(null, 1e6), lines = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((d) => d.t === 'run'); let n = 0, out = 0;
for (const d of lines) seen.judge(d.record.rle); // 먼저 모두 모은 뒤, 자기 자신 말고 또 있는지 본다 → 녹화를 처음 쓴 판도 되짚어 찾는다
for (const d of lines) {
  if (store.runs.get(d.id).status !== 'accepted') continue; n++;
  const F = Recycled.of(d.record.rle), hit = F.filter((f) => seen.has(f, 2)).length;
  const { s, b } = replay(d.record, { judge }), why = stateHash(s) !== d.record.hash ? 'replay' : b.verdict() || (Recycled.bad(hit, F.length) ? 'recycled-hand' : null); if (!why) continue;
  out++; console.log(d.at, d.id, '점수', d.sum.score, '→', why); if (process.argv.includes('--apply')) store.add({ t: 'revoke', id: d.id, why, at: new Date().toISOString() });
}
console.log(`인정된 ${n}판 중 ${out}판이 지금 기준으로는 봇입니다${out && !process.argv.includes('--apply') ? ' (--apply 로 순위에서 내립니다)' : ''}`);
