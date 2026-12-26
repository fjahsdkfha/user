// 실험용 OS 수준 스피드핵: 프로세스가 보는 시계만 SPEED 배로 돌린다. FULL=1 이면 대기 시간까지 일관되게 줄인다.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <poll.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/epoll.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
static double k = 1; static int full; static int64_t base[16]; static int ready;
static int64_t raw(clockid_t c) { struct timespec t; syscall(SYS_clock_gettime, c, &t); return t.tv_sec * 1000000000LL + t.tv_nsec; }
__attribute__((constructor)) static void start(void) { const char *s = getenv("SPEED"); k = s ? atof(s) : 1; full = getenv("FULL") != 0; for (int i = 0; i < 12; i++) if (i != 2 && i != 3) base[i] = raw(i); /* 프로세스마다 같은 기준점 */ const char *b = getenv("SPEED_BASE_MONO"), *r = getenv("SPEED_BASE_REAL"); if (b) base[1] = base[4] = base[6] = base[7] = atoll(b); if (r) base[0] = base[5] = atoll(r); ready = 1; }
static int scaled(clockid_t c) { return ready && c >= 0 && c < 12 && c != 2 && c != 3; }
// SPEED_FILE 이 있으면 배율을 실행 중에 바꾼다. 바뀌는 순간 누적 이득을 보존해 시계가 뒤로 가지 않게 한다.
#include <stdio.h>
static const char *ctl; static int64_t gain, lastRead, segStart; static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER; static double cur = 1;
static int64_t extra(int64_t mono) { pthread_mutex_lock(&mu); if (!segStart) segStart = mono; if (mono - lastRead > 20000000) { lastRead = mono; FILE *f = fopen(ctl, "r"); double n = cur; if (f) { if (fscanf(f, "%lf", &n) != 1) n = cur; fclose(f); } if (n != cur) { gain += (int64_t)((mono - segStart) * (cur - 1)); segStart = mono; cur = n; } } int64_t r = gain + (int64_t)((mono - segStart) * (cur - 1)); pthread_mutex_unlock(&mu); return r; }
static int64_t fake(clockid_t c, int64_t t) { if (!ctl) { ctl = getenv("SPEED_FILE"); if (!ctl) ctl = ""; } if (*ctl) return t + extra(raw(1)); return base[c] + (int64_t)((t - base[c]) * k); }
int clock_gettime(clockid_t c, struct timespec *t) { if (!scaled(c)) return syscall(SYS_clock_gettime, c, t); int64_t v = fake(c, raw(c)); t->tv_sec = v / 1000000000LL; t->tv_nsec = v % 1000000000LL; return 0; }
#include <sys/time.h>
int gettimeofday(struct timeval *restrict t, void *restrict z) { (void)z; int64_t v = ready ? fake(0, raw(0)) : raw(0); t->tv_sec = v / 1000000000LL; t->tv_usec = v % 1000000000LL / 1000; return 0; }
// 절대 시각 대기는 실제 시각으로 되돌려야 멈추지 않는다
static struct timespec back(clockid_t c, const struct timespec *a) { int64_t r = raw(c), left = a->tv_sec * 1000000000LL + a->tv_nsec - fake(c, r); if (left < 0) left = 0; if (full) left = (int64_t)(left / k); r += left; struct timespec o = {r / 1000000000LL, r % 1000000000LL}; return o; }
typedef int (*tw)(pthread_cond_t *, pthread_mutex_t *, const struct timespec *); typedef int (*cw)(pthread_cond_t *, pthread_mutex_t *, clockid_t, const struct timespec *);
int pthread_cond_clockwait(pthread_cond_t *c, pthread_mutex_t *m, clockid_t id, const struct timespec *a) { static cw f; if (!f) f = (cw)dlsym(RTLD_NEXT, "pthread_cond_clockwait"); if (!scaled(id)) return f(c, m, id, a); struct timespec t = back(id, a); return f(c, m, id, &t); }
int pthread_cond_timedwait(pthread_cond_t *c, pthread_mutex_t *m, const struct timespec *a) { static tw f; if (!f) f = (tw)dlvsym(RTLD_NEXT, "pthread_cond_timedwait", "GLIBC_2.3.2"); int64_t v = a->tv_sec * 1000000000LL; clockid_t id = v > 1000000000000000000LL ? 0 : 1; if (!ready) return f(c, m, a); struct timespec t = back(id, a); return f(c, m, &t); }
int epoll_wait(int e, struct epoll_event *v, int n, int ms) { static int (*f)(int, struct epoll_event *, int, int); if (!f) f = dlsym(RTLD_NEXT, "epoll_wait"); return f(e, v, n, full && ms > 0 ? (int)(ms / k + .5) : ms); }
int poll(struct pollfd *p, nfds_t n, int ms) { static int (*f)(struct pollfd *, nfds_t, int); if (!f) f = dlsym(RTLD_NEXT, "poll"); return f(p, n, full && ms > 0 ? (int)(ms / k + .5) : ms); }
