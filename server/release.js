// 배포물 서명. 빌드한 곳에서 Ed25519 개인키로 서명하고, 서버는 공개키로 확인한 파일만 내보낸다.
// 개인키는 서버에 두지 않는다. 서버가 뚫려 파일이 바뀌어도 서명을 새로 만들 수 없다.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
export const sha = (d, enc = 'hex') => createHash('sha256').update(d).digest(enc);
const walk = (root, dir) => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(root, `${dir}/${e.name}`) : [`${dir}/${e.name}`])).sort();
/** 서명 대상: 서버 코드, 공용 코드, 온라인 빌드 */
export const covered = (root) => ['server', 'src', 'dist/online'].flatMap((d) => walk(root, d)).filter((f) => !f.endsWith('/manifest.json')).concat('package.json', 'package-lock.json');
export function signRelease(root, keyFile) {
  if (!existsSync(keyFile)) { mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 }); const { privateKey, publicKey } = generateKeyPairSync('ed25519'); writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 }); writeFileSync(keyFile.replace(/\.key$/, '.pub'), publicKey.export({ type: 'spki', format: 'pem' })); }
  const files = Object.fromEntries(covered(root).map((f) => [f, sha(readFileSync(path.join(root, f)))])), body = JSON.stringify({ at: new Date().toISOString(), files });
  writeFileSync(path.join(root, 'dist/online/manifest.json'), JSON.stringify({ body, sig: sign(null, Buffer.from(body), createPrivateKey(readFileSync(keyFile))).toString('base64') }));
}
/** 하나라도 다르면 예외. 목록에 없는 파일이 끼어든 경우도 잡는다 */
export function checkRelease(root, pubFile) {
  if (!existsSync(pubFile)) throw new Error(`공개키가 없습니다: ${pubFile} (npm run build:online 을 먼저 실행하세요)`);
  const m = JSON.parse(readFileSync(path.join(root, 'dist/online/manifest.json'), 'utf8'));
  if (!verify(null, Buffer.from(m.body), createPublicKey(readFileSync(pubFile)), Buffer.from(m.sig, 'base64'))) throw new Error('배포물 서명이 맞지 않습니다');
  const { at, files } = JSON.parse(m.body), now = covered(root);
  for (const f of now) if (files[f] !== sha(readFileSync(path.join(root, f)))) throw new Error(`서명 뒤에 바뀐 파일: ${f}`);
  for (const f in files) if (!now.includes(f)) throw new Error(`사라진 파일: ${f}`);
  return at;
}
