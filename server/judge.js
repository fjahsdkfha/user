// 손동작 판정기를 서버에만 둔다. 공개된 모델을 그대로 쓰면 공격자가 자기 컴퓨터에서 통과할 때까지 미리 시험할 수 있다.
// secrets/judge.json (저장소에 넣지 않음) = { model, limit, proof }.  만드는 법: tools/learn/train.py <특징> secrets/judge.json --secret
import { existsSync, readFileSync } from 'node:fs';
export function loadJudge(file) {
  if (!existsSync(file)) return { judge: {}, secret: false };
  const { model, limit, proof } = JSON.parse(readFileSync(file, 'utf8')), n = model?.b1?.length;
  if (!n || model.w1.length !== n * 22 || model.w2.length !== n || model.mu.length !== 22 || model.sd.length !== 22 || !(limit > 0) || !Number.isFinite(proof)) throw new Error(`판정기 파일이 잘못되었습니다: ${file}`);
  return { judge: { model, limit, proof }, secret: true };
}
