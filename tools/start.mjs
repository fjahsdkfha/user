// npm start: 빌드 → 로컬 서버 → 브라우저 열기
import { spawn } from 'node:child_process';
import { buildAll } from './build.mjs';
import { serve } from './serve.mjs';
await buildAll();
const { url } = await serve(8080).catch(() => serve(0)), page = `${url}/guarded.html`;
console.log(`게임: ${page}\n무방비 버전: ${url}/baseline.html\n끝내려면 Ctrl+C`);
const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', page]] : process.platform === 'darwin' ? ['open', [page]] : ['xdg-open', [page]];
spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
