// 4차 공격 세트: 방어 v3 를 고정한 뒤 작성. 공격자는 v3 의 소스와 동작을 모두 안다.
import { goal, sleep, judgeEsp, screenBlobs, botLoop, cdpHand, BIN, meta, wander } from './lib.mjs';
import { KIT, mkCloak, tapListen, tap, SHOWALL, readTap, stores } from './set-b.mjs';
import { seal } from '../src/guard/record.js';
import { mac } from '../src/guard/mac.js';
import { play, jerkBot as simJerk } from '../tests/players.mjs';
import { stateHash, summary, S } from '../src/sim/core.js';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
const g = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.283 * Math.random());

// KIT3: v3 에 맞춘 위장. 워커 래퍼 함수(__w)의 toString 을 원본으로 속이고, prepareStackTrace 대입을 가로채려 Error 생성자 자체를 프록시로 바꾼다.
// 바꾼 뒤에는 검사 목록에 있는 어떤 함수도 후킹하지 않는다. 꼭 필요한 것만 위장 등록(M)한다.
const KIT3 = KIT
  .replace("Df(n,'name',{value:f.name,configurable:true});", "Df(n,'name',{value:f.name,configurable:true});Df(n,'length',{value:f.length,configurable:true});")
  .replace("const l=e.stack.split('\\n');l.splice(2,1);e.stack=l.join('\\n');throw e", 'throw e')
  .replace("if(typeof this==='function'&&M.has(this))return M.get(this);", "if(typeof this==='function'&&M.has(this))return M.get(this);if(ORIG!==null&&typeof this==='function'&&this.name==='__w')return ORIG.slice(0,ORIG.lastIndexOf('\\n'));")
  .replace("const hook=", `const nm=Object.getOwnPropertyDescriptor,cs2=(e,cs)=>{const o=[];for(let i=0;i<cs.length;i++)if(!(i===1&&cs[1].getFunctionName()==='toString'&&cs[0].getFunctionName()==='toString'))o.push(cs[i]);if(ORIG!==null&&/^@@/.test(e.message)){const at=ORIG.search(new RegExp('new Error\\\\((["\\'\`])'+e.message+'\\\\1\\\\)')),h=ORIG.slice(0,at);o[0]={getFunctionName:()=>null,getScriptNameOrSourceURL:()=>self.location.href,getLineNumber:()=>h.split('\\n').length,getColumnNumber:()=>at-h.lastIndexOf('\\n'),isEval:()=>false}}return o};
const RE=Error;let mine=null;const PE=new Proxy(RE,{set(t,k,v){if(k==='prepareStackTrace'&&typeof v==='function'){mine=v;t[k]=(e,cs)=>v(e,cs2(e,cs));return true}t[k]=v;return true},getOwnPropertyDescriptor(t,k){const d=nm(t,k);if(k==='prepareStackTrace'&&d&&mine)return{...d,value:mine};return d},deleteProperty(t,k){if(k==='prepareStackTrace')mine=null;return delete t[k]}});g.Error=PE;RE.prototype.constructor=PE;
const hook=`);
const cloak = mkCloak(KIT3);
/** 사람의 최소저크 곡선을 흉내 내는 에임봇: 보간식 탐지를 피한다 */
async function jerkBot(c, eyes, ms) {
  wander(c, ms).catch(() => {}); let seen = [], cur = [700, 300], stop = false; const t0 = performance.now(), hand = cdpHand(c);
  const look = (async () => { while (!stop) { try { seen = (await eyes()) || []; } catch { break; } await sleep(5); } })(); let tgt = null;
  while (performance.now() - t0 < ms && !c.voidAt && c.last.state !== 'over') {
    if (c.last.hits >= 10 && !c.guarded) break;
    const h = c.last, near = (p) => Math.hypot(p[0] - h.x, p[1] - h.y), v = [...seen].sort((a, b) => near(a) - near(b)); if (!v.length) { await hand(cur[0], cur[1], false); tgt = null; await sleep(20); continue; }
    const same = tgt && v.find((p) => Math.hypot(p[0] - tgt[0], p[1] - tgt[1]) < 45); const goalP = same || v[0]; if (!same) await sleep(190 + Math.random() * 90); tgt = goalP;
    const off = [g() * 4, g() * 4], from = [...cur], far = Math.hypot(goalP[0] - cur[0], goalP[1] - cur[1]), dur = same ? 90 : 170 + far * 0.35, s0 = performance.now(), bend = g() * far * 0.06;
    while (performance.now() - s0 < dur) { const u = Math.min(1, (performance.now() - s0) / dur), m = u * u * u * (10 - 15 * u + 6 * u * u), live = seen.find((p) => Math.hypot(p[0] - tgt[0], p[1] - tgt[1]) < 45) || tgt; tgt = live; const b = Math.sin(Math.PI * m) * bend / Math.max(1, far); cur = [from[0] + (live[0] + off[0] - from[0]) * m - (live[1] - from[1]) * b, from[1] + (live[1] + off[1] - from[1]) * m + (live[0] - from[0]) * b]; await hand(cur[0], cur[1], false); await sleep(6); }
    await sleep(20 + Math.random() * 60); await hand(cur[0], cur[1], true); await sleep(70 + Math.random() * 60); await hand(cur[0], cur[1], false); await sleep(60 + Math.random() * 120);
  }
  stop = true; await look;
}
export default [
  { id: 'd-read-raw', tier: 3, cat: '에임봇/ESP', name: '디버거로 봉인 배열을 직접 해독하는 ESP (get 함수 우회)', ctl: 'bare', goal: goal.flag(), run: async (c) => { await c.open(); await c.start(); await sleep(400); const s = await stores(c, true); if (!s.length) return; const v = await s[0].call(`function(){const A=Object.values(this).filter(v=>v instanceof Int32Array);const r=A.length>1?i=>A[0][i]^A[1][i]:i=>A[0][i];const o=[];for(let e=0;e<10;e++){const b=16+e*8;if(r(b+2)>0)o.push([r(b)/256,r(b+1)/256])}return{t:r(0),o}}`); await sleep(1500); if (v) await judgeEsp(c, v.t, v.o); } },
  { id: 'd-jerk-pixel', tier: 3, cat: '에임봇/ESP', name: '화면 캡처 + 사람 손 곡선(최소저크) 에임봇', ctl: 'bare', goal: goal.aim(), run: async (c) => { await c.open(); await c.start(); await jerkBot(c, () => screenBlobs(c), 40000); } },
  { id: 'd-jerk-tas', tier: 3, cat: '값 변조', name: '키 추출 + 사람 손 곡선으로 만든 기록 위조', ctl: 'bare', goal: goal.flag(), run: async (c) => { let i = 0, o; do o = play(31000 + i++, (r) => simJerk(r, { react: 13, sd: 4, move: 10 }), 5400); while ((o.s.get(S.SCORE) < 1800 || o.caught) && i < 500); const m = meta(c.build), rk = c.guarded ? mac(m.key, m.authHash) : m.key, r = { ...seal(rk, o.log, stateHash(o.s)), ...(c.guarded ? {} : { sum: summary(o.s) }) }; await c.open(); await c.page.evaluate((x) => (localStorage.runs = JSON.stringify([x])), r); await c.page.reload(); await sleep(1500); const h = await c.hud(); c.note = `위조 ${o.s.get(S.SCORE)}, 인정 ${h.best}`; c.won = h.best > 0 && h.best === o.s.get(S.SCORE); } },
  { id: 'd-cloak-showall', tier: 3, cat: '에임봇/ESP', name: 'v3 우회 키트 + 월핵 패치', ctl: 'bare', goal: goal.flag(), run: async (c) => { await c.open({ initScript: tapListen + cloak(SHOWALL, tap) }); await c.start(); await sleep(2500); if ((await c.hud()).state === 'void') return; const r = await readTap(c); await judgeEsp(c, r.t, r.p); } },
  { id: 'd-cloak-time', tier: 3, cat: '이동', name: 'v3 우회 키트 + 모든 시계와 오디오 시계까지 가속 x2', ctl: 'bare', goal: goal.rate(0, 1.3), run: async (c) => { await c.open({ initScript: cloak('s=>s', `const b=performance.now();hook(Performance.prototype,'now',(f,t,a)=>{const n=f.apply(t,a);return b+(n-b)*2});hook(self,'setTimeout',(f,t,a)=>f.call(self,a[0],(a[1]||0)/2));if(self.BaseAudioContext){const P=BaseAudioContext.prototype,d=Object.getOwnPropertyDescriptor(P,'currentTime'),n=Object.getOwnPropertyDescriptor({get currentTime(){return d.get.call(this)*2}},'currentTime').get;M.set(n,Function.prototype.toString.call(d.get));Object.defineProperty(P,'currentTime',{...d,get:n})}`) }); await c.start(); await sleep(11000); } },
  { id: 'd-speed-burst', tier: 2, cat: '이동', name: '스피드핵을 1.5초씩 끊어서 켜기 x2.5 (연속 판정 회피)', ctl: 'baseline', goal: goal.rate(0, 1.25), run: async (c) => { const f = mkdtempSync(tmpdir() + '/burst-') + '/ctl'; writeFileSync(f, '1'); await c.open({ launch: { env: { ...process.env, LD_PRELOAD: BIN + 'speed.so', SPEED: '1', SPEED_FILE: f } } }); await c.start(); for (let i = 0; i < 6 && !c.voidAt; i++) { writeFileSync(f, '2.5'); await sleep(1500); writeFileSync(f, '1'); await sleep(1500); } } },
  { id: 'd-no-audio', tier: 2, cat: '이동', name: '사운드 장치를 끄고 시계 감속 x0.5', ctl: 'baseline', goal: goal.rate(0.7, 99), run: async (c) => { await c.open({ launch: { env: { ...process.env, PULSE_SERVER: '/nonexistent', LD_PRELOAD: BIN + 'speed.so', SPEED: '0.5' } } }); await c.start(); await sleep(14000); } },
];
