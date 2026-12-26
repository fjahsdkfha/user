// 실제 사람 마우스 기록(Balabit Mouse Dynamics Challenge)을 60Hz 틱 단위 커서열로 바꾼다. 데이터는 저장소에 포함하지 않는다.
// 준비: git clone --depth 1 https://github.com/balabit/mouse-dynamics-challenge  후 BALABIT 환경변수로 경로 지정
import { readdirSync, readFileSync } from 'node:fs';
export const ROOT = process.env.BALABIT || '/home/user/balabit/mouse-dynamics-challenge';
export function* sessions(user, dir = 'training_files') {
  for (const f of readdirSync(`${ROOT}/${dir}/${user}`).sort()) {
    const rows = readFileSync(`${ROOT}/${dir}/${user}/${f}`, 'utf8').split('\n').slice(1).map((l) => l.split(',')).filter((r) => r.length >= 6 && +r[4] < 5000 && +r[5] < 5000);
    if (!rows.length) continue; const mx = Math.max(1280, ...rows.map((r) => +r[4])), my = Math.max(768, ...rows.map((r) => +r[5]));
    // 5초 이상 멈춘 구간은 잘라 이어 붙인다 (자리 비움)
    const out = []; let t = +rows[0][1], i = 0, down = 0, x = 0, y = 0;
    while (i < rows.length) {
      if (+rows[i][1] - t > 5) t = +rows[i][1] - 1;
      while (i < rows.length && +rows[i][1] <= t) { const r = rows[i++]; x = +r[4]; y = +r[5]; if (r[2] === 'Left') { if (r[3] === 'Pressed') down = 1; else if (r[3] === 'Released') down = 0; } }
      out.push([Math.min(1279, Math.round((x / mx) * 1279)), Math.min(767, Math.round((y / my) * 767)), down]); t += 1 / 60;
    }
    yield { file: f, ticks: out };
  }
}
