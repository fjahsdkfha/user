// 한 판을 서버가 직접 진행한다. 클라이언트가 보낼 수 있는 것은 "그 순간의 입력" 뿐이고, 점수는 서버의 시뮬레이션에서만 나온다.
//  - 난수는 서버 시계로 0.1초마다 하나씩 공개된다. 그 전에는 아무도 다음 난수를 모르므로 미리 계산하거나 여러 번 시도해 고를 수 없다.
//  - 구간 j 의 입력은 공개 뒤 정해진 시간 안에 와야 한다. 시계를 늦춰 생각할 시간을 버는 방법이 없다.
//  - 클라이언트가 계산한 상태 해시가 다르면 클라이언트가 변조된 것이다.
import { S, FP, CHUNK, PlainStore, stateHash, summary, validInput, isTouch, curX, curY } from '../src/sim/core.js';
import { W, H } from '../src/sim/map.js';
import { Sim, ghostSeed } from '../src/sim/epoch.js';
import { Behavior } from '../src/guard/behavior.js';
import { RunLog, evidence } from '../src/guard/record.js';
import { MAX_MS } from '../src/guard/reflex.js';
import { mac, macEq } from '../src/guard/mac.js';
export const CHUNK_MS = 100, GRACE = 2000, MAX_TICKS = 60 * 60 * 20;
export class Run {
  /** key: 이 판 전용 서명 키, rand(): 예측할 수 없는 int32 */
  constructor({ id, seed, key, now, rand, judge }) {
    this.id = id; this.seed = seed; this._key = key; this._rand = rand; this.t0 = now; this.next = 0; this.done = null; this._last = now; this._direct = 0; this._touch = 0;
    this.s = new PlainStore(); this.log = new RunLog(seed); const L = this.log; this._sim = new Sim(this.s, (j) => L.ent[j]); this.b = new Behavior(ghostSeed(seed), judge);
  }
  /** 지금까지 공개할 때가 된 난수. 클라이언트가 많이 밀리면 더 주지 않고 판을 끝낸다 */
  release(now) {
    const out = []; if (this.done) return out;
    if (now - this._due(this.next) > GRACE) { this.finish('late'); return out; }
    if (this.log.ticks >= MAX_TICKS) { this.finish(null); return out; }
    while (this.t0 + this.log.ent.length * CHUNK_MS <= now) { const j = this.log.ent.length; this.log.ent.push(this._rand() | 0); out.push([j, this.log.ent[j]]); }
    return out;
  }
  _due(j) { return this.t0 + (j + 1) * CHUNK_MS; }
  /** w = [구간, 틱 수, 렉 표시, 상태 해시, ...입력, 서명 2] */
  chunk(w, now) {
    if (this.done) return;
    const n = w[1], j = w[0];
    if (w.length < 6 || !(n >= 1 && n <= CHUNK) || w.length !== 6 + n) return this.finish('format');
    if (!macEq(mac(this._key, w.subarray(0, 4 + n)), [w[4 + n], w[5 + n]])) return this.finish('signature');
    if (j !== this.next || this._partial) return this.finish('order');
    if (j >= this.log.ent.length) return this.finish('early');
    if (now - this._due(j) > GRACE) return this.finish('late');
    const { s, b, log } = this;
    for (let i = 0; i < n; i++) {
      const input = w[4 + i]; if (!validInput(input)) return this.finish('input');
      if (s.get(S.OVER)) return this.finish('format');
      b.observe(s, input, i ? undefined : log.ent[j]); this._pointing(input); this._sim.step(input); log.push(input);
    }
    if (stateHash(s) !== w[3]) return this.finish('state');
    // 렉으로 늘어진 구간에서는 사람도 반응할 수 있으므로 반사신경 검사에서 뺀다. 남발하면 기록으로 인정하지 않는다
    const slow = !!w[2] || now - this._last > MAX_MS + 60; b.reflex.wall(slow ? MAX_MS + 1 : 0); if (slow) log.slow.push(j);
    this._last = now; this.next++; if (n < CHUNK) this._partial = true;
    if (s.get(S.OVER)) this.finish(null);
  }
  /** 화면 스틱의 커서는 항상 플레이어에서 220px 떨어진 원(또는 화면 가장자리) 위에 있다. 그 밖의 터치 사격은 화면을 직접 찍은 것이다 */
  _pointing(i) {
    if (!isTouch(i) || !((i >> 4) & 1)) return; this._touch++;
    const x = curX(i), y = curY(i), r = Math.hypot(x - this.s.get(S.X) / FP, y - this.s.get(S.Y) / FP);
    if (Math.abs(r - 220) > 30 && x > 12 && y > 12 && x < W - 13 && y < H - 13) this._direct++;
  }
  /** why: 끝난 까닭. null 이면 정상 종료 */
  finish(why) {
    if (this.done) return this.done;
    const { s, b, log } = this, sum = summary(s); log.ent.length = Math.min(log.ent.length, Math.ceil(log.ticks / CHUNK));
    const touch = this._touch > 10, verdict = why && why !== 'late' ? why : b.verdict();
    const soft = why === 'late' ? 'late' : log.slow.length > 5 + 0.3 * log.ent.length ? 'laggy' : this._direct > 90 ? 'direct' : b.soft() ? 'unproven' : touch || b.moves.n >= 8 || sum.score < 800 ? null : 'few-moves'; // 판정할 만큼 조준하지 않고 점수만 낸 판
    return (this.done = { status: verdict ? 'rejected' : soft ? 'unverified' : 'accepted', reason: verdict || soft, touch, sum, evidence: evidence(b), record: { v: 2, seed: log.seed, ticks: log.ticks, hash: stateHash(s), rle: log.rle, ent: log.ent, slow: log.slow } });
  }
}
