// npm run online : 온라인 서버 시작
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkRelease } from './release.js';
import { loadJudge } from './judge.js';
import { Store } from './store.js';
import { createApp } from './app.js';
import { Recycled } from './recycled.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), env = process.env, sec = path.resolve(env.SECRETS_DIR || path.join(root, 'secrets')), data = path.resolve(env.DATA_DIR || path.join(root, 'data'));
const die = (e) => { console.error('시작하지 않았습니다: ' + e.message); process.exit(1); };
try {
  const at = checkRelease(root, env.RELEASE_PUB || path.join(sec, 'sign.pub'));
  const kf = path.join(sec, 'server.key'); if (!env.SERVER_SECRET && !existsSync(kf)) { mkdirSync(sec, { recursive: true, mode: 0o700 }); writeFileSync(kf, randomBytes(32).toString('hex'), { mode: 0o600 }); }
  const secret = env.SERVER_SECRET || readFileSync(kf, 'utf8').trim(); if (secret.length < 32) throw new Error('SERVER_SECRET 은 32자 이상이어야 합니다');
  const { judge, secret: hidden } = loadJudge(env.JUDGE || path.join(sec, 'judge.json')), store = new Store(path.join(data, 'runs.jsonl'), secret);
  const dir = path.join(root, 'dist/online'), builds = readdirSync(dir).filter((f) => /^b-.*\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')));
  const { srv } = createApp({ builds, judge, store, secret, recycled: new Recycled(path.join(data, 'traces.bin')), trustProxy: env.TRUST_PROXY === '1', log: (o) => console.log(JSON.stringify(o)) });
  if (!hidden) console.warn('주의: secrets/judge.json 이 없어 공개된 판정기를 씁니다. 공격자가 미리 시험해 볼 수 있습니다');
  srv.on('error', die).listen(+env.PORT || 8080, env.HOST || '127.0.0.1', () => console.log(`온라인 서버 http://${env.HOST || '127.0.0.1'}:${srv.address().port}  빌드 ${builds.length}개, 서명 시각 ${at}, 저장된 판 ${store.n}`));
} catch (e) { die(e); }
