# 사람/봇 이동 분류기 학습. 사용법: python train.py <특징 폴더> <출력 js>
import sys, glob, os, json, numpy as np
from sklearn.neural_network import MLPClassifier
D, OUT = sys.argv[1], sys.argv[2]; NF = 22; SECRET = '--secret' in sys.argv; SEED = int.from_bytes(os.urandom(4), 'little') if SECRET else 0; rng = np.random.default_rng(SEED)
def load(p): a = np.fromfile(p, np.float32).reshape(-1, NF + 1); return a[:, 0].astype(int), np.clip(a[:, 1:], -10, 60)
F = {os.path.basename(p)[:-4]: load(p) for p in sorted(glob.glob(D + '/*.bin'))}
trH = ['office-user7', 'office-user12', 'office-user16', 'office-user21', 'office-user9'] + [f'legit-{i}' for i in (0, 1000, 2000, 3000)]
teH = ['office-user15', 'office-user20', 'office-user23', 'office-user29', 'office-user35'] + [f'legit-{i}' for i in (4000, 5000, 6000, 7000)]
mcA, mcB = [f'mc-{i}' for i in range(20)], [f'mc-{i}' for i in range(20, 40)] # 실제 게임(마인크래프트) 플레이어: 20명 학습, 20명 시험
trB = ['bot-' + b for b in ('지수감쇠', '최소저크', '등속', '스프링', '베지어', '사인', '윈드마우스', '시그마로그', '혼합', '가우스')] + ['game-최소저크', 'game-지수감쇠', 'game-시그마로그']; teB = ['bot-' + b for b in ('스플라인', '사람재생')]
if SECRET: trB += ['bot-걸러냄', 'bot-스플라인']; teB = ['bot-사람재생'] # 공격자가 볼 수 없으므로 시험용 계열까지 모두 배운다
def pick(names, n, half): # 봇은 앞 절반 판으로 학습, 뒤 절반으로 시험
    X = []
    for k in names:
        r, x = F[k]; m = r < r.max() / 2 if half else slice(None); x = x[m]; X.append(x[rng.integers(0, len(x), n)])
    return np.concatenate(X)
H, B = np.concatenate([pick(trH, 26000, False), pick(mcA, 9000, False)]), pick(trB, 36000, True); X = np.concatenate([H, B]); y = np.r_[np.zeros(len(H)), np.ones(len(B))]
mu, sd = X.mean(0), X.std(0) + 1e-6; Z = (X - mu) / sd
clf = MLPClassifier((int(os.environ.get("HID", 20)),), alpha=1e-3, max_iter=60, early_stopping=True, batch_size=1024, learning_rate_init=3e-3, random_state=SEED or 1).fit(Z, y)
W1, W2 = clf.coefs_; b1, b2 = clf.intercepts_; logit = lambda x: (np.maximum(((x - mu) / sd) @ W1 + b1, 0) @ W2 + b2)[:, 0]
L = {k: logit(x) for k, (r, x) in F.items()}
print('정확도(학습셋)', round(clf.score(Z, y), 3)); print('이동당 평균 로짓', {k: round(float(v.mean()), 2) for k, v in L.items()})
def runs(k, half=False):
    r, _ = F[k]; v = L[k]; hm = r.max() / 2; return [v[r == i] for i in np.unique(r) if not (half and i < hm)]
R = {k: runs(k, k.startswith(('bot-', 'game-'))) for k in F}
# 0 아래에서 다시 시작하는 누적합 검정도 시험했지만 실제 게이머 4000명 중 9명을 잘못 잡아 쓰지 않는다
peak = lambda s: np.maximum.accumulate(np.cumsum(s)).max() if len(s) else 0
names = {'게이머(시험)': teH[5:], '사무(시험)': teH[:5], '마크(시험)': mcB, '학습에 쓴 사람': trH + mcA}
for g, lim in ((0.6, 3),): # 애매한 이동(로짓 0)은 증거로 치지 않는다
    print('사람별 평균 배율(1 미만이어야 함)', round(max(float(np.mean(np.exp(g * np.clip(L[k], -6, lim)))) for ks in names.values() for k in ks), 3)); c = 0.0; sc = lambda v: g * np.clip(v, -6, lim) - c
    P = {k: np.array([peak(sc(v)) for v in R[k]]) for k in F}; print('실제 브라우저 봇', {k: [(len(v), round(float(np.sum(sc(v))), 1)) for v in R[k]] for k in F if k.startswith('log-')})
    for T in (9.2, 11.5, 13.8):
        print(f'g={g} lim={lim} c={c:.2f} T={T} | 오탐', {n: f'{sum(int((P[k] >= T).sum()) for k in ks)}/{sum(len(P[k]) for k in ks)}' for n, ks in names.items()}, '| 봇', {k.replace('bot-', ''): round(float((P[k] >= T).mean()), 2) for k in trB + teB}, '이동수', int(np.ceil(T / (g * lim - c))))
hi, lo, g, c = 3.0, -6.0, 0.6, 0.0
f = lambda a: [round(float(v), 4) for v in np.ravel(a)]
if SECRET: # 서버 전용: 난수 씨앗, 문턱이 매번 다르고 공개되지 않는다. 문턱은 시험용 실제 사람에게서 정한다
    hum = np.concatenate([P[k] for ks in names.values() for k in ks]); limit = round(float(max(16, np.sort(hum)[-3] + 1 + rng.random() * 3)), 2); proof = round(float(-2 - rng.random() * 2), 2)
    print('비공개 문턱에서 오탐', int((hum >= limit).sum()), '/', len(hum), '| 봇', {k: round(float((P[k] >= limit).mean()), 2) for k in trB + teB})
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True); fd = os.open(OUT, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600); os.write(fd, json.dumps(dict(model=dict(mu=f(mu), sd=f(sd), w1=f(W1.T), b1=f(b1), w2=f(W2), b2=f(b2)[0], g=g, lo=lo, hi=hi), limit=limit, proof=proof)).encode()); os.close(fd); sys.exit()
open(OUT, 'w').write('// 자동 생성: tools/learn/train.py. 실제 게이머 4,000명, 마인크래프트 플레이어 20명, 사무 사용자 5명의 이동과 봇 10계열(+게임 안 봇 3종)로 학습\nexport default ' + json.dumps(dict(mu=f(mu), sd=f(sd), w1=f(W1.T), b1=f(b1), w2=f(W2), b2=f(b2)[0], g=g, lo=lo, hi=hi)) + ';\n')
print('실제 브라우저 봇 로짓', {k: [round(float(v), 1) for v in L[k][:32]] for k in F if k.startswith('log-')})
