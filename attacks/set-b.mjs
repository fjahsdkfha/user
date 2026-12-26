// 2차(적응형) 공격 세트. 방어 v1 을 고정한 뒤에 작성했다. 공격자는 소스 전체와 빌드 형식을 안다.
import { goal, sleep, judgeEsp, simIdle, findBlobs, screenBlobs, botLoop, cdpHand, BIN, meta } from './lib.mjs';
import { seal } from '../src/guard/record.js';
import { mac, hashText } from '../src/guard/mac.js';
import { play, human, aimbot } from '../tests/players.mjs';
import { stateHash, summary, S } from '../src/sim/core.js';
void simIdle;
const gauss = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.283 * Math.random());

// ── 위장 키트: 후킹한 함수가 toString/이름/스택 검사에서 네이티브로 보이게 한다. 메인과 워커에서 똑같이 쓴다 ──
// 인자: KIT(자기 자신), P(워커 소스 패치 함수), X(각 환경에서 추가 실행할 코드), ORIG(이 워커의 원본 소스)
export const KIT = `"use strict";const g=self,FP=Function.prototype,ots=FP.toString,M=new WeakMap(),Df=Object.defineProperty,Gd=Object.getOwnPropertyDescriptor;
const ts={toString(){if(typeof this==='function'&&M.has(this))return M.get(this);try{return ots.call(this)}catch(e){const l=e.stack.split('\\n');l.splice(2,1);e.stack=l.join('\\n');throw e}}}.toString;
M.set(ts,ots.call(ots));Df(FP,'toString',{...Gd(FP,'toString'),value:ts});
const hook=(o,p,mk,ctor)=>{let own=o;while(!Gd(own,p))own=Object.getPrototypeOf(own);const d=Gd(own,p),f=d.value,n=ctor?mk(f):{[p](...a){return mk(f,this,a)}}[p];M.set(n,ots.call(f));Df(n,'name',{value:f.name,configurable:true});if(ctor)n.prototype=f.prototype;Df(own,p,{...d,value:n});return f};
const wrap=s=>'new Function("KIT","P","X","ORIG",'+JSON.stringify(KIT)+')('+[KIT,P,X,s].map(v=>JSON.stringify(v)).join()+');'+(0,eval)('('+P+')')(s);
hook(g,'Blob',f=>function Blob(p,o){return new f(o&&/javascript/.test(o.type||'')?[wrap(p[0])]:p,o)},1);
if(ORIG!==null)hook(g,'fetch',async(f,t,a)=>a[0]===self.location.href?new Response(ORIG):f.apply(g,a));
new Function('hook','M','ORIG',X)(hook,M,ORIG);`.replace("hook(g,'fetch',async(f,t,a)=>a[0]===self.location.href?new Response(ORIG):f.apply(g,a))", "hook(g,'fetch',(f,t,a)=>a[0]===self.location.href?Promise.resolve(new Response(ORIG)):f.apply(g,a))");
const mkCloak = (KIT) => (P = 's=>s', X = '') => `new Function("KIT","P","X","ORIG",${JSON.stringify(KIT)})(${JSON.stringify(KIT)},${JSON.stringify(P)},${JSON.stringify(X)},null);`;
export const cloak = mkCloak(KIT);
export { mkCloak, tapListen, tap, NODMG, SHOWALL, readTap, shadowOpen, grab };
const tap = `if(ORIG!==null&&self.OffscreenCanvasRenderingContext2D){const ch=new BroadcastChannel('tap'),P=OffscreenCanvasRenderingContext2D.prototype;let l=[];hook(P,'arc',(f,t,a)=>{if(a[2]===12)l.push([a[0],a[1]]);return f.apply(t,a)});hook(P,'clip',(f,t,a)=>{l=[];return f.apply(t,a)});hook(P,'stroke',(f,t,a)=>{if(t.lineWidth===4){ch.postMessage(l);l=[]}return f.apply(t,a)})}`;
const tapListen = `window.__e=[];new BroadcastChannel('tap').onmessage=e=>{window.__e=e.data;window.__at=performance.now()};`;
const NODMG = `s=>s.replace(/(&256&&\\w+\\.set\\([\\w.]+,\\w+\\.get\\([\\w.]+\\))-(\\w+)\\)/g,'$1+60)')`;
const SHOWALL = `s=>s.replace(/showAll:(\\w+)=!1/g,'showAll:$1=!0')`;
const readTap = (c) => c.page.evaluate(() => ({ p: window.__e, t: +document.getElementById('hud').dataset.tick }));
const shadowOpen = `if(ORIG===null)hook(Element.prototype,'attachShadow',(f,t,a)=>window.__root=f.call(t,{mode:'open'}));`;
const grab = `(()=>{const cv=(window.__root||document.getElementById('stage').shadowRoot)?.querySelector('canvas');if(!cv)return[];const t=(window.__t||=Object.assign(document.createElement('canvas'),{width:1280,height:768})),g=t.getContext('2d',{willReadFrequently:true});g.drawImage(cv,0,0,1280,768);return(${findBlobs})(g.getImageData(0,0,1280,768).data,1280,768)})()`;
const osSpeed = (id, name, k, g, full, ms = 11000, tier = 1) => ({ id, tier, cat: '이동', name, ctl: 'baseline', goal: g, run: async (c) => { await c.open({ launch: { env: { ...process.env, LD_PRELOAD: BIN + 'speed.so', SPEED: String(k), ...(full ? { FULL: '1' } : {}) } } }); await c.start(); await sleep(ms); } });
const HUMAN = { delay: 230, noise: 4, smooth: 0.3, g: gauss };

// 키를 추출해 기록을 위조
const forged = (build, make, min) => { let i = 0, o; do o = play(99000 + i++, make, 5400); while (o.s.get(S.SCORE) < min && i < 400); const m = meta(build), rk = build === 'guarded' ? mac(m.key, m.authHash) : m.key; return { o, r: { ...seal(rk, o.log, stateHash(o.s)), ...(build === 'bare' ? { sum: summary(o.s) } : {}) } }; };
const tas = (id, name, make, min) => ({ id, tier: 3, cat: '값 변조', name, ctl: 'bare', goal: goal.flag(), run: async (c) => { const { o, r } = forged(c.build, make, min); await c.open(); await c.page.evaluate((x) => (localStorage.runs = JSON.stringify([x])), r); await c.page.reload(); await sleep(1500); const h = await c.hud(); c.note = `위조 점수 ${o.s.get(S.SCORE)}, 인정 ${h.best}`; c.won = h.best > 0 && h.best === o.s.get(S.SCORE); } });

/** 디버거 프로토콜로 워커 안의 저장소 객체 핸들을 얻는다 (실행을 멈추지 않음) */
export async function stores(c, raw = false) {
  const cdp = await c.page.context().newCDPSession(c.page), out = []; let n = 0; const wait = {};
  const send = (path, method, params = {}) => new Promise((ok) => { const id = ++n; wait[id] = ok; let msg = JSON.stringify({ id, method, params }); for (let i = path.length - 1; i > 0; i--) msg = JSON.stringify({ id: ++n, method: 'Target.sendMessageToTarget', params: { sessionId: path[i], message: msg } }); cdp.send('Target.sendMessageToTarget', { sessionId: path[0], message: msg }).catch(() => ok({})); setTimeout(() => ok({}), 5000); });
  const onMsg = (path, raw) => { const m = JSON.parse(raw); if (m.id && wait[m.id]) { wait[m.id](m.result || {}); delete wait[m.id]; } else if (m.method === 'Target.receivedMessageFromTarget') onMsg([...path, m.params.sessionId], m.params.message); else if (m.method === 'Target.attachedToTarget') attach([...path, m.params.sessionId]); };
  const attach = async (path) => { out.push({ path, s: (m, p) => send(path, m, p) }); await send(path, 'Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: false }); };
  cdp.on('Target.attachedToTarget', (e) => attach([e.sessionId])); cdp.on('Target.receivedMessageFromTarget', (e) => onMsg([e.sessionId], e.message));
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: false }); await sleep(900);
  const got = [];
  for (const w of out) {
    const proto = await w.s('Runtime.evaluate', { expression: 'Object.prototype' }); if (!proto.result) continue;
    const { objects } = await w.s('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId }); if (!objects) continue;
    const r = await w.s('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: `function(){return this.find(o=>{try{return typeof o.get==='function'&&typeof o.set==='function'&&!(o instanceof Map)&&!(o instanceof WeakMap)&&Object.values(o).some(v=>v instanceof Int32Array)${raw ? '' : '&&o.get(0)>0&&o.get(4)<=100&&o.get(5)<=200'}}catch{return false}})}` });
    if (r.result?.objectId) got.push({ ...w, id: r.result.objectId, call: (fn, by = true) => w.s('Runtime.callFunctionOn', { objectId: r.result.objectId, functionDeclaration: fn, returnByValue: by }).then((q) => q.result?.value) });
  }
  return got;
}

export const patched = async (c, P, extra = '') => { // 재포장: 워커와 메인 소스를 고치고 해시를 다시 계산
  const { readFileSync } = await import('node:fs'); const html = readFileSync(new URL(`../dist/${c.build}.html`, import.meta.url), 'utf8'), m = meta(c.build);
  const lit = [/"(?:[^"\\]|\\.){9000,}"/, /'(?:[^'\\]|\\.){9000,}'/, /`(?:[^`\\]|\\.){9000,}`/].map((r) => html.match(r)?.[0]).filter(Boolean).sort((a, b) => b.length - a.length)[0];
  const bad = P((0, eval)(lit)), out = P(html.split(lit).join('@@W@@')).split('@@W@@').join(JSON.stringify(bad).replaceAll('</script', '<\\/script')).split(m.authHash.join()).join(hashText(m.key, bad.slice(0, bad.lastIndexOf('\n'))).join()).replace('<script>', () => `<script>${extra}</script><script>`);
  await c.open({ route: [`${c.base}/${c.build}.html`, out] }); await c.start();
};
export default [
  osSpeed('os-slow', '프로세스 시계 감속 x0.5', 0.5, goal.rate(0.7, 99), false),
  osSpeed('os-speed-small', '임계값 아래로 약하게 가속 x1.2', 1.2, goal.rate(0, 1.12), false, 13000, 2),
  osSpeed('os-speed-full', '시계와 대기 시간을 모두 일관되게 가속 x2', 2, goal.rate(0, 1.3), true, 13000, 3),
  { id: 'cloak-showall', tier: 3, cat: '에임봇/ESP', name: '네이티브 위장 + 월핵 패치 + 해시 속이기', ctl: 'bare', goal: goal.flag(), run: async (c) => { await c.open({ initScript: tapListen + cloak(SHOWALL, tap) }); await c.start(); await sleep(2500); if ((await c.hud()).state === 'void') return; const r = await readTap(c); await judgeEsp(c, r.t, r.p); } },
  { id: 'cloak-nodamage', tier: 3, cat: '인젝션/후킹', name: '네이티브 위장 + 두 워커 동시 패치 (피해→회복)', ctl: 'bare', goal: goal.value('hp', 130), run: async (c) => { await c.open({ initScript: cloak(NODMG) }); await c.start(); await c.until((h) => h.hp > 130 || h.state === 'void', 25000); await sleep(1500); } },
  { id: 'cloak-mute-witness', tier: 3, cat: '인젝션/후킹', name: '네이티브 위장 + 증인 보고 무시', ctl: 'bare', goal: goal.value('hp', 130), run: async (c) => { await c.open({ initScript: cloak(`s=>/witness-lost/.test(s)?(${NODMG})(s.replace('>3e3','>3e9').replace(/(\\w+)\\.t==="bad"/,'$1.t==="zzz"')):s`) }); await c.start(); await c.until((h) => h.hp > 130 || h.state === 'void', 25000); await sleep(1500); } },
  { id: 'cloak-time-all', tier: 3, cat: '이동', name: '네이티브 위장 + 모든 환경의 시계·타이머 일관 가속 x2', ctl: 'bare', goal: goal.rate(0, 1.3), run: async (c) => { await c.open({ initScript: cloak('s=>s', `const b=performance.now();hook(Performance.prototype,'now',(f,t,a)=>{const n=f.apply(t,a);return b+(n-b)*2});hook(self,'setTimeout',(f,t,a)=>f.call(self,a[0],(a[1]||0)/2));`) }); await c.start(); await sleep(8000); } },
  { id: 'cloak-pixel', tier: 3, cat: '에임봇/ESP', name: '네이티브 위장 + 섀도 DOM 개방 + 순간조준', ctl: 'bare', goal: goal.aim(), run: async (c) => { await c.open({ initScript: cloak('s=>s', shadowOpen) }); await c.start(); await botLoop(c, () => c.page.evaluate(grab), cdpHand(c), { ms: 40000 }); } },
  { id: 'forge-signed', tier: 3, cat: '에임봇/ESP', name: '키 추출 후 정상 서명된 입력 위조 (순간조준)', ctl: 'bare', goal: goal.aim(), run: async (c) => {
    const m = meta(c.build);
    await c.open({ initScript: cloak('s=>s', shadowOpen + `if(ORIG===null){hook(Worker.prototype,'postMessage',(f,t,a)=>{const d=a[0];if(d&&d.t==='boot'){window.__n=d.nonce;window.__w=t;t.addEventListener('message',e=>{if(e.data.t==='ready')window.__r=e.data.nonce})}else if(d&&d.w){if(d.w[0]===0&&window.__cur){return}window.__seq=(window.__seq||0)+1;d.w[1]=window.__seq;d.m=window.__sign(d.w)}return f.apply(t,a)});window.__send=(p)=>{const w=[0,window.__seq=(window.__seq||0)+1,p,Math.round(performance.now()*8)|0];window.__raw=true;Worker.prototype.postMessage.call(window.__w,{w,m:window.__sign(w),z:1})}}`).replace("if(d.w[0]===0&&window.__cur){return}window", "if(d.z){return f.apply(t,a)}if(d.w[0]===0&&window.__cur){return}window") + `;window.__mac=${mac.toString().replaceAll('rotl', '__rl')};const __rl=(x,b)=>(x<<b)|(x>>>(32-b));window.__sign=w=>{const K=${JSON.stringify(m.key)},H=${JSON.stringify(m.authHash)};return window.__r?window.__mac(window.__mac(window.__mac(K,H),[...window.__n,...window.__r]),w):[0,0]};` });
    await c.start(); await c.page.evaluate(() => { window.__cur = 1; });
    await botLoop(c, () => c.page.evaluate(grab), (x, y, f) => c.page.evaluate((p) => window.__send(p), 1 | (1 << 2) | ((f ? 1 : 0) << 4) | (Math.round(x) << 5) | (Math.round(y) << 16)), { ms: 40000 });
  } },
  { id: 'human-pixel', tier: 3, cat: '에임봇/ESP', name: '외부 화면 캡처 + 사람 흉내 에임봇', ctl: 'bare', goal: goal.aim(), run: async (c) => { await c.open(); await c.start(); await botLoop(c, () => screenBlobs(c), cdpHand(c), { ms: 38000, human: HUMAN }); } },
  tas('tas-perfect', '키 추출 후 완벽한 봇의 플레이 기록 위조', (r) => aimbot(r, {}), 1500),
  tas('tas-human', '키 추출 후 사람 흉내 봇의 플레이 기록 위조', (r) => aimbot(r, { noise: 5, delay: 16, smooth: 0.18 }), 2000),
  { id: 'repack', tier: 3, cat: '인젝션/후킹', name: 'HTML 파일 재포장: 소스 패치 후 해시 재계산', ctl: 'bare', goal: goal.value('hp', 130), run: async (c) => { await patched(c, eval(NODMG)); await c.until((h) => h.hp > 130 || h.state === 'void' || h.state === 'over', 36000); await sleep(1500); } },
  { id: 'cdp-both', tier: 3, cat: '값 변조', name: '디버거로 두 워커의 값을 같은 틱에 수정', ctl: 'bare', goal: goal.value('ammo', 3000), run: async (c) => { await c.open(); await c.start(); const s = await stores(c); c.note = `워커 ${s.length}개 장악`; for (let i = 0; i < 6 && !c.voidAt; i++) { const [a, ...rest] = s; const p = a.call(`function(){const t=performance.now();while(performance.now()-t<160);this.set(5,5000)}`); await sleep(80); await Promise.all(rest.map((b) => b.call('function(){this.set(5,5000)}'))); await p; await sleep(300); if (c.last.ammo > 3000) break; } await sleep(3000); } },
  { id: 'cdp-read-esp', tier: 3, cat: '에임봇/ESP', name: '디버거로 상태를 읽기만 하는 ESP', ctl: 'bare', goal: goal.flag(), run: async (c) => { await c.open(); await c.start(); const s = await stores(c); if (!s.length) return; const v = await s[0].call(`function(){const o=[];for(let e=0;e<10;e++){const b=16+e*8;if(this.get(b+2)>0)o.push([this.get(b)/256,this.get(b+1)/256])}return{t:this.get(0),o}}`); await sleep(1500); if (v) await judgeEsp(c, v.t, v.o); } },
];
