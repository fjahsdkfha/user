// 판 기록 저장소. 한 줄에 하나씩 덧붙이기만 하고, 각 줄의 서명이 앞줄의 서명을 포함한다.
// 줄을 고치거나 지우거나 끼워 넣으면 다음 시작 때 드러난다. (마지막 줄들을 통째로 잘라 낸 경우는 head 파일과 비교해 찾는다)
import { createHmac } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
export class Store {
  constructor(file, secret) {
    this._f = file; this._k = secret; this._h = '0'; this.n = 0; this.best = new Map(); this.touch = new Map(); this.runs = new Map();
    mkdirSync(path.dirname(file), { recursive: true });
    if (existsSync(file)) for (const line of readFileSync(file, 'utf8').split('\n')) if (line) {
      let e; try { e = JSON.parse(line); } catch { throw new Error(`기록 ${this.n + 1}번째 줄을 읽을 수 없습니다`); } const { h, ...d } = e;
      if (this._sign(d) !== h) throw new Error(`기록이 변조되었습니다: ${this.n + 1}번째 줄`); this._h = h; this.n++; this._apply(d);
    }
    if (existsSync(file + '.head')) { const [n, h] = readFileSync(file + '.head', 'utf8').split(' '); if (+n > this.n || (+n === this.n && h !== this._h)) throw new Error(`기록이 잘려 나갔습니다: ${n}줄이어야 하는데 ${this.n}줄입니다`); }
    else if (this.n) throw new Error('기록의 head 파일이 없습니다');
  }
  _sign(d) { return createHmac('sha256', this._k).update(this._h + JSON.stringify(d)).digest('base64url'); }
  _apply(d) {
    if (d.t === 'revoke') { const r = this.runs.get(d.id); if (r) r.status = 'revoked'; return this._rank(r?.player); }
    this.runs.set(d.id, { id: d.id, player: d.player, status: d.status, touch: !!d.touch, score: d.sum.score, gold: d.sum.gold }); this._rank(d.player);
  }
  _rank(p) { let best = 0, gold = 0, hand = 0; for (const r of this.runs.values()) if (r.player === p && r.status === 'accepted') { if (r.touch) hand = Math.max(hand, r.score); else best = Math.max(best, r.score); gold += r.gold; } this.best.set(p, { best, gold }); this.touch.set(p, { best: hand }); }
  add(d) { const h = this._sign(d); appendFileSync(this._f, JSON.stringify({ ...d, h }) + '\n'); this._h = h; this.n++; writeFileSync(this._f + '.tmp', `${this.n} ${h}`); renameSync(this._f + '.tmp', this._f + '.head'); this._apply(d); }
  of(player) { const m = this.best.get(player); return m ? { best: Math.max(m.best, this.touch.get(player).best), gold: m.gold } : { best: 0, gold: 0 }; }
  /** 화면 스틱은 사람인지 판별할 손동작이 거의 남지 않는다. 마우스 순위를 더럽히지 않도록 따로 매긴다 */
  board(n = 10) { return { mouse: this._top(this.best, n), touch: this._top(this.touch, n) }; }
  _top(m, n) { return [...m].filter(([, v]) => v.best > 0).sort((a, b) => b[1].best - a[1].best).slice(0, n).map(([p, v]) => ({ player: p.slice(0, 4), best: v.best })); }
}
