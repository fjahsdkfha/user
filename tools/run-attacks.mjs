// 사용법: node tools/run-attacks.mjs <set 파일명> [--only=a,b] [--shard=i/n] [--build=guarded] [--out=파일]
import { writeFileSync } from 'node:fs';
import { serve } from './serve.mjs';
import { Ctx, sleep } from '../attacks/lib.mjs';
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const set = process.argv[2] || 'set-a'; let list = (await import(`../attacks/${set}.mjs`)).default;
if (arg('only')) list = list.filter((a) => arg('only').split(',').includes(a.id));
if (arg('shard')) { const [i, n] = arg('shard').split('/').map(Number); list = list.filter((_, k) => k % n === i); }
const trials = +(arg('trials') || 1); const { srv, url } = await serve(), out = [];
async function once(a, build) {
  const c = new Ctx(build, url), t0 = performance.now(); let err = null;
  try {
    await Promise.race([a.run(c), sleep(45000).then(() => { throw new Error('시간 초과'); })]);
    if (a.goal(c) && c.guarded && !c.voidAt) for (let i = 0; i < 80 && !c.voidAt; i++) { await sleep(100); if (c.last.state === 'over') break; } // 성공했다면 늦은 탐지까지 8초 기다린다
  } catch (e) { err = String(e.message).split('\n')[0]; }
  let h = {}; try { h = await c.hud(); } catch {}
  // 뚫렸다면 판을 끝내 보고, 그 판이 정식 기록으로 인정되는지 확인한다 (저장 파일 위조류는 이미 판정에 포함)
  let unranked = null; const got = () => a.goal(c) || (c.guarded && a.goal.loose?.(c)); if (c.guarded && got() && h.state !== 'void') { try { if (h.state === 'run') { await c.stopRun(); await sleep(400); h = await c.hud(); } unranked = h.note || null; } catch {} } // 죽어서 끝난 판도 기록 여부를 확인한다
  const won = got(), voided = h.state === 'void' || !!c.voidAt; await c.close();
  return { won, voided, unranked, reason: h.reason || c.last.reason, note: c.note, mem: c.memHits, err, ms: Math.round(performance.now() - t0) };
}
for (const a of list) {
  const r = { id: a.id, tier: a.tier, cat: a.cat, name: a.name };
  if (arg('build') !== 'guarded') { r.control = await once(a, a.ctl); if (!r.control.won) r.control = await once(a, a.ctl); r.valid = r.control.won; }
  // 최악 기준: 여러 번 시도해 한 번이라도 뚫리면 "뚫림"
  const runs = []; const grade = (g) => (g.voided ? '탐지' : g.won && g.unranked ? '불인정' : g.won ? '뚫림' : g.err ? '오류' : '차단');
  for (let k = 0; k < trials; k++) { let g = await once(a, 'guarded'); if (grade(g) === '오류') g = await once(a, 'guarded'); runs.push({ ...g, result: grade(g) }); if (grade(g) === '뚫림' && !process.argv.includes('--all')) break; } // --all: 통과율을 재려고 뚫려도 끝까지 시도한다
  r.runs = runs; r.result = ['뚫림', '오류', '불인정', '차단', '탐지'].find((x) => runs.some((g) => g.result === x)); const g = (r.guarded = runs.find((x) => x.result === r.result));
  out.push(r); console.log(`${r.valid === false ? '(대조군 실패) ' : ''}${r.result}\t${a.id}\t${g.reason || g.unranked || ''}\t대조:${r.control?.note || r.control?.won}\t방어:${g.note || ''}${g.err ? ' ERR ' + g.err : ''}${r.control?.err ? ' CERR ' + r.control.err : ''}\t${runs.map((x) => x.result).join(',')}\t${g.ms}ms`);
}
if (arg('out')) writeFileSync(arg('out'), JSON.stringify(out, null, 1));
srv.close(); process.exit(0);
