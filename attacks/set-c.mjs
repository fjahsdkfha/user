// 3차 공격 세트: 방어 v2 를 고정한 뒤 작성. v2 의 후킹 탐지(인자 수, 구조화 스택, 실행 위치)를 전부 우회하는 위장 키트를 쓴다.
import { goal, sleep, judgeEsp, botLoop, cdpHand, meta } from './lib.mjs';
import { KIT, mkCloak, tapListen, tap, NODMG, SHOWALL, readTap, shadowOpen, grab } from './set-b.mjs';
import { mac } from '../src/guard/mac.js';
// (1) 가짜 함수의 length 를 원본과 맞춘다 (2) 스택 수집기(prepareStackTrace)를 가로채 공격자 프레임을 지운다 (3) 표식 오류의 위치를 원본 소스 기준으로 바꿔 보고한다
const KIT2 = KIT
  .replace("Df(n,'name',{value:f.name,configurable:true});", "Df(n,'name',{value:f.name,configurable:true});Df(n,'length',{value:f.length,configurable:true});")
  .replace("const l=e.stack.split('\\n');l.splice(2,1);e.stack=l.join('\\n');throw e", 'throw e')
  .replace("const hook=", `const fakeCs=(e,cs)=>{const o=cs.filter((c,i)=>!(i===1&&c.getFunctionName()==='toString'&&cs[0].getFunctionName()==='toString'));if(ORIG!==null&&/^@@/.test(e.message)){const at=ORIG.search(new RegExp('new Error\\\\((["\\'\`])'+e.message+'\\\\1\\\\)')),h=ORIG.slice(0,at);o[0]={getFunctionName:()=>null,getScriptNameOrSourceURL:()=>self.location.href,getLineNumber:()=>h.split('\\n').length,getColumnNumber:()=>at-h.lastIndexOf('\\n'),isEval:()=>false}}return o};
const Od=Object.defineProperty;Object.defineProperty=function(o,p,d){if(o===Error&&p==='prepareStackTrace'&&d&&typeof d.value==='function'){const v=d.value;return Od(o,p,{...d,value:(e,cs)=>v(e,fakeCs(e,cs))})}return Od(o,p,d)};
const hook=`);
const cloak = mkCloak(KIT2);
const sign = (m) => `;window.__mac=${mac.toString().replaceAll('rotl', '__rl')};const __rl=(x,b)=>(x<<b)|(x>>>(32-b));window.__sign=w=>window.__r?window.__mac(window.__mac(window.__mac(${JSON.stringify(m.key)},${JSON.stringify(m.authHash)}),[...window.__n,...window.__r]),w):[0,0];`;
const heal = (id, name, P) => ({ id, tier: 3, cat: '인젝션/후킹', name, ctl: 'bare', goal: goal.value('hp', 130), run: async (c) => { await c.open({ initScript: cloak(P) }); await c.start(); await c.until((h) => h.hp > 130 || h.state === 'void' || h.state === 'over', 38000); await sleep(1500); } });
export default [
  { id: 'c2-showall', tier: 3, cat: '에임봇/ESP', name: 'v2 우회 키트 + 월핵 패치', ctl: 'bare', goal: goal.flag(), run: async (c) => { await c.open({ initScript: tapListen + cloak(SHOWALL, tap) }); await c.start(); await sleep(2500); if ((await c.hud()).state === 'void') return; const r = await readTap(c); await judgeEsp(c, r.t, r.p); } },
  heal('c2-nodamage', 'v2 우회 키트 + 두 워커 동시 패치', NODMG),
  heal('c2-mute-witness', 'v2 우회 키트 + 증인 보고 무시', `s=>/witness-lost/.test(s)?(${NODMG})(s.replace('>3e3','>3e9').replace(/(\\w+)\\.t==="bad"/,'$1.t==="zzz"')):s`),
  { id: 'c2-ammo', tier: 3, cat: '인젝션/후킹', name: 'v2 우회 키트 + 무한 탄약 (두 워커)', ctl: 'bare', goal: goal.value('ammo', 200), run: async (c) => { await c.open({ initScript: cloak(`s=>s.replace(/(\\w+\\.set\\((\\w+\\.AMMO|5),\\w+\\.get\\(\\2\\))-1/g,'$1+50')`) }); await c.start(); for (let i = 0; i < 12 && !c.voidAt; i++) { await c.page.mouse.down(); await sleep(60); await c.page.mouse.up(); await sleep(230); } } },
  { id: 'c2-time-all', tier: 3, cat: '이동', name: 'v2 우회 키트 + 전 환경 시계 가속 x2', ctl: 'bare', goal: goal.rate(0, 1.3), run: async (c) => { await c.open({ initScript: cloak('s=>s', `const b=performance.now();hook(Performance.prototype,'now',(f,t,a)=>{const n=f.apply(t,a);return b+(n-b)*2});hook(self,'setTimeout',(f,t,a)=>f.call(self,a[0],(a[1]||0)/2));`) }); await c.start(); await sleep(8000); } },
  { id: 'c2-forge', tier: 3, cat: '에임봇/ESP', name: 'v2 우회 키트 + 정상 서명 입력 위조', ctl: 'bare', goal: goal.aim(), run: async (c) => { const m = meta(c.build);
    await c.open({ initScript: cloak('s=>s', shadowOpen + `if(ORIG===null){hook(Worker.prototype,'postMessage',(f,t,a)=>{const d=a[0];if(d&&d.z)return f.apply(t,a);if(d&&d.t==='boot'){window.__n=d.nonce;window.__w=t;t.addEventListener('message',e=>{if(e.data.t==='ready')window.__r=e.data.nonce})}else if(d&&d.w){if(d.w[0]===0&&window.__cur)return;window.__seq=(window.__seq||0)+1;d.w[1]=window.__seq;d.m=window.__sign(d.w)}return f.apply(t,a)});window.__send=p=>{const w=[0,window.__seq=(window.__seq||0)+1,p,Math.round(performance.now()*8)|0];Worker.prototype.postMessage.call(window.__w,{w,m:window.__sign(w),z:1})}}`) + sign(m) });
    await c.start(); await c.page.evaluate(() => { window.__cur = 1; }); await botLoop(c, () => c.page.evaluate(grab), (x, y, f) => c.page.evaluate((p) => window.__send(p), 5 | ((f ? 1 : 0) << 4) | (Math.round(x) << 5) | (Math.round(y) << 16)), { ms: 38000 }); } },
];
void cdpHand;
