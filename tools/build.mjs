// 세 가지 빌드: baseline(무방비) / bare(워커 구조만, 탐지 끔) / guarded(전체 방어)
import { build } from 'esbuild';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashText } from '../src/guard/mac.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = async (entry, define = {}) => {
  const r = await build({ entryPoints: [path.join(root, 'src/app', entry)], bundle: true, write: false, minify: true, mangleProps: /^_[a-z]/, format: 'iife', target: 'chrome120', define, charset: 'utf8', legalComments: 'none' });
  return r.outputFiles[0].text;
};
const html = (js) => readFileSync(path.join(root, 'src/app/index.html'), 'utf8').replace('/*APP*/', () => js.replaceAll('</script', '<\\/script'));
export async function buildAll(out = path.join(root, 'dist')) {
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'baseline.html'), html(await bundle('baseline.js')));
  for (const [name, on] of [['bare', false], ['guarded', true]]) {
    const b = randomBytes(8), key = [b.readInt32LE(0), b.readInt32LE(4)]; // 빌드마다 다른 키
    const base = { __GUARD__: String(on), __KEY__: JSON.stringify(key) };
    const wit = await bundle('witness.js', base);
    const auth = await bundle('authority.js', { ...base, __WITNESS_SRC__: JSON.stringify(wit) });
    const main = await bundle('main.js', { ...base, __AUTH_SRC__: JSON.stringify(auth), __AUTH_HASH__: JSON.stringify(hashText(key, auth)) });
    writeFileSync(path.join(out, name + '.html'), html(main));
    writeFileSync(path.join(out, name + '.meta.json'), JSON.stringify({ key, authHash: hashText(key, auth) }));
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await buildAll(); console.log('dist/ 빌드 완료: baseline.html, bare.html, guarded.html'); }
