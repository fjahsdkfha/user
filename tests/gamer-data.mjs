// 실제 게이머 조준 기록(CS:GO, 정상 1만 명 / 핵 2천 명)을 읽는다. 데이터는 저장소에 없다.
// 받는 곳: kaggle.com/datasets/emstatsl/csgo-cheating-dataset  →  CSGO=폴더 로 지정
import { openSync, readSync, closeSync } from 'node:fs';
export const ROOT = process.env.CSGO || '/home/user/csgo/data';
export const ENG = 30, T = 192, V = 5; // 교전 30회 × 192틱(32Hz) × [Δyaw, Δpitch, 적까지 yaw, 적까지 pitch, 발사]
export function* players(kind, from, to) {
  const fd = openSync(`${ROOT}/${kind}/${kind}.npy`, 'r'), n = ENG * T * V, buf = Buffer.alloc(n * 4);
  try { for (let p = from; p < to; p++) { if (readSync(fd, buf, 0, buf.length, 128 + p * n * 4) < buf.length) return; yield { id: p, a: new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)) }; } } finally { closeSync(fd); }
}
