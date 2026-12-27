// 세 가지 빌드: baseline(무방비) / bare(워커 구조만, 탐지 끔) / guarded(전체 방어)
import { build } from 'esbuild';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashText } from '../src/guard/mac.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = async (entry, define = {}, keep = false) => {
  const r = await build({ entryPoints: [path.join(root, 'src/app', entry)], bundle: true, write: false, minify: true, mangleProps: /^_[a-z]/, format: 'iife', target: 'chrome120', define, charset: 'utf8', legalComments: keep ? 'inline' : 'none' });
  return r.outputFiles[0].text;
};
// 난독화: 빌드할 때마다 변수 이름, 문자열 암호, 제어 흐름이 전부 달라진다. 막는 장치가 아니라 분석 비용을 올리는 장치다.
// 자기 위치를 재는 표식(@@)과 자기 소스를 읽는 이름(__w)은 그대로 두어야 자가 검사가 동작한다.
const scramble = async (code, seed, hot) => {
  const { default: O } = await import('javascript-obfuscator').catch(() => ({ default: null })); if (!O) { if (!scramble.warned) console.warn('javascript-obfuscator 가 없어 난독화 없이 빌드합니다 (npm i 로 설치)'); scramble.warned = true; return code; }
  // 워커는 매 틱 도는 코드라 제어 흐름만 뒤섞는다(90초 기록 재계산 22→25ms). 문자열 암호화는 화면 쪽에 써서 워커 소스를 통째로 감춘다
  const how = hot ? { stringArray: false, controlFlowFlatteningThreshold: 0.75 } : { stringArray: true, stringArrayThreshold: 1, stringArrayEncoding: ['rc4'], stringArrayRotate: true, stringArrayShuffle: true, controlFlowFlatteningThreshold: 0.2 };
  return O.obfuscate(code, { seed, target: 'browser-no-eval', compact: true, renameGlobals: false, reservedNames: ['^__w$'], reservedStrings: ['@@[AW]$'], identifierNamesGenerator: 'hexadecimal', /* 짧은 이름은 난독화에서 뺀 자가 검사 코드의 이름과 겹쳐 게임이 켜지지 않는다 */ controlFlowFlattening: true, numbersToExpressions: true, simplify: true, selfDefending: false, ...how }).getObfuscatedCode();
};
// 워커 전체를 함수 하나로 감싼다. 그 함수의 toString 이 곧 자기 소스라서 스스로 해시할 수 있다.
const wrap = (code) => `function __w(){${code}}\n__w();`, fnText = (src) => src.slice(0, src.lastIndexOf('\n'));
const html = (js, page = (t) => t) => page(readFileSync(path.join(root, 'src/app/index.html'), 'utf8')).replace('/*APP*/', () => js.replaceAll('</script', '<\\/script'));
export async function buildAll(out = path.join(root, 'dist'), { hard = false } = {}) {
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'baseline.html'), html(await bundle('baseline.js')));
  for (const [name, on, test] of [['bare', false], ['guarded', true], ['human-test', true, true]]) {
    const b = randomBytes(8), key = [b.readInt32LE(0), b.readInt32LE(4)]; // 빌드마다 다른 키
    const base = { __ONLINE__: 'false', __GUARD__: String(on), __TEST__: String(!!test), __KEY__: JSON.stringify(key) };
    const hide = (c, hot) => (on && hard ? scramble(c, randomBytes(4).readUInt32LE(), hot) : c);
    const wit = wrap(await hide(await bundle('witness.js', base, on && hard), true));
    const auth = wrap(await hide(await bundle('authority.js', { ...base, __WITNESS_SRC__: JSON.stringify(wit) }, on && hard), true)), authHash = hashText(key, fnText(auth));
    const main = await hide(await bundle('main.js', { ...base, __AUTH_SRC__: JSON.stringify(auth), __AUTH_HASH__: JSON.stringify(authHash) }, on && hard));
    writeFileSync(path.join(out, name + '.html'), html(main));
    writeFileSync(path.join(out, name + '.meta.json'), JSON.stringify({ key, authHash }));
  }
}
/** 온라인 빌드 n 벌. 키·이름·제어 흐름이 서로 다르고, 서버가 시간마다 바꿔 내보낸다 */
export async function buildOnline(n = 4, { hard = true, out = path.join(root, 'dist/online') } = {}) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); const list = [];
  for (let i = 0; i < n; i++) {
    const b = randomBytes(16), key = [b.readInt32LE(0), b.readInt32LE(4)], id = b.subarray(8).toString('hex'), base = { __ONLINE__: 'true', __GUARD__: 'true', __TEST__: 'false', __KEY__: JSON.stringify(key) }, hide = (c, hot) => (hard ? scramble(c, randomBytes(4).readUInt32LE(), hot) : c);
    const src = wrap(await hide(await bundle('online.js', base, hard), true)), auth = fnText(src), authHash = hashText(key, auth);
    const main = await hide(await bundle('main.js', { ...base, __AUTH_SRC__: JSON.stringify(src), __AUTH_HASH__: JSON.stringify(authHash) }, hard));
    const o = { id, key, authHash, auth, html: html(main, (t) => t.replace('<meta name="claude:search"', '<meta name="launch" content="@LAUNCH@"><meta name="claude:search"').replace('끝내고 저장', '끝내기').replace('조명입니다.</span>', '조명입니다.</span><span id="board"></span>')) };
    writeFileSync(path.join(out, `b-${id}.json`), JSON.stringify(o)); list.push(o);
  }
  return list;
}
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--online')) {
  const { signRelease } = await import('../server/release.js'); await buildOnline(+(process.argv.find((a) => /^\d+$/.test(a)) || 4)); signRelease(root, process.env.SIGN_KEY || path.join(root, 'secrets/sign.key')); console.log('온라인 빌드 완료: dist/online (서명됨)');
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildAll(undefined, { hard: process.argv.includes('--release') || process.argv.includes('--hard') });
  // 더블클릭으로 바로 실행하는 단일 파일을 저장소 맨 위에 둔다
  if (process.argv.includes('--release')) for (const [a, b] of [['guarded', 'play.html'], ['baseline', 'play-unprotected.html'], ['human-test', 'play-human-test.html']]) copyFileSync(path.join(root, 'dist', a + '.html'), path.join(root, b));
  console.log('dist/ 빌드 완료: baseline.html, bare.html, guarded.html'); }
