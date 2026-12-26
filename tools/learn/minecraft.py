# 마인크래프트 플레이 중 마우스 기록(NyleSiddiqui/Minecraft-Mouse-Dynamics-Dataset, 40raw.zip)을 60Hz 상대 좌표로 바꾼다.
# 사용법: python3 -I tools/learn/minecraft.py <masterTrain.csv 등> <출력 폴더>. 게임이 커서를 가운데로 되돌리는 점프는 지운다.
import csv, sys, numpy as np, os
src, out = sys.argv[1], sys.argv[2]; per = {}
with open(src) as f:
    rd = csv.reader(f); h = next(rd); it, ix, iy, ib, iid = h.index('Timestamp'), h.index('X'), h.index('Y'), h.index('Button Pressed'), h.index('Subject ID')
    for r in rd:
        try: per.setdefault(r[iid], []).append((float(r[it]), float(r[ix]), float(r[iy])))
        except ValueError: pass
warp = 0; tot = 0
for u, L in per.items():
    a = np.array(L); a = a[np.argsort(a[:, 0], kind='stable')]; t, x, y = a.T; dx, dy, dt = np.diff(x), np.diff(y), np.diff(t)
    j = (np.abs(dx) + np.abs(dy) > 250) | (dt > 5); warp += int(j.sum()); tot += len(dx); dx[j] = 0; dy[j] = 0
    k = 1280 / 2176; X = np.r_[0, np.cumsum(dx)] * k; Y = np.r_[0, np.cumsum(dy)] * k; g = np.r_[0, np.cumsum(np.minimum(dt, 1.0))]
    grid = np.arange(0, g[-1], 1 / 60); i = np.searchsorted(g, grid, side='right') - 1
    np.stack([X[i], Y[i]], 1).astype(np.float32).tofile(f'{out}/{os.path.basename(src)[6:-4]}-{u}.f32')
print(src, '사람', len(per), '점프', warp, '/', tot)
