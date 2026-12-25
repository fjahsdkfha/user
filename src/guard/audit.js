import { PlainStore, S, handInput, summary } from '../sim/core.js';
import { Sim, EPOCH, REVEAL_LAG, applyMsg, newHand } from '../sim/epoch.js';
// 메인 스레드의 지연 감사자. 순수 계산만 하므로 네이티브 함수 후킹의 영향을 받지 않는다.
// 확인하는 것: (1) 입력이 실제로 보낸 마우스/키보드와 일치 (2) 화면에 나온 수치가 재계산 결과와 일치
const FIELDS = ['hp', 'ammo', 'gold', 'score', 'kills', 'shots', 'hits', 'x', 'y'];
export class Auditor {
  constructor() { this.bad = null; this._sent = new Map(); this._hand = newHand(); }
  sent(seq, type, p) { this._sent.set(seq, [type, p]); }
  begin(seq) { this._secrets = []; this._sim = null; this._k = 0; this._hud = new Map(); this._seq = Math.max(this._seq || 0, 0); this._startSeq = seq; this._top = 0; this.secrets = this._secrets; }
  hud(h) {
    if (!this._hud) return;
    if (h.tick < this._top) this.bad ||= 'audit-order';
    this._top = h.tick; this._hud.set(h.tick, h);
    if (h.tick > (this._k + REVEAL_LAG) * EPOCH + 90) this.bad ||= 'audit-missing';
  }
  reveal({ k, secret, inputs, seqs }) {
    if (this.bad || !this._hud) return;
    if (k !== this._k || inputs.length !== EPOCH || seqs.length !== EPOCH) { this.bad = 'audit-format'; return; }
    this._secrets[k] = secret; this._sim ||= new Sim(new PlainStore(), (i) => this._secrets[i]);
    const s = this._sim.s;
    for (let i = 0; i < EPOCH; i++) {
      if (seqs[i] < this._seq) { this.bad = 'audit-seq'; return; }
      while (this._seq < seqs[i]) { const m = this._sent.get(++this._seq); if (!m) { this.bad = 'audit-seq'; return; } applyMsg(this._hand, m[0], m[1]); this._sent.delete(this._seq); }
      if (handInput(s, this._hand) !== inputs[i]) { this.bad = 'audit-input'; return; }
      this._sim.step(inputs[i]);
      const t = s.get(S.TICK), h = this._hud.get(t);
      if (h) { const v = summary(s); for (const f of FIELDS) if (h[f] !== v[f]) { this.bad = 'audit-state'; return; } this._hud.delete(t); }
    }
    this._k++;
  }
}
