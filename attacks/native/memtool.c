// 실험용 값 스캐너: 이 저장소의 테스트가 직접 띄운 브라우저 프로세스에만 사용한다.
// 명령: scan V | next V | write V | quit
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
typedef struct { uint64_t a; uint8_t k; } Hit;            // k: 0=V8 Smi, 1=int32, 2=double
static Hit *h; static size_t n, cap; static int fd; static char maps[64];
static void add(uint64_t a, int k) { if (n == cap) { cap = cap ? cap * 2 : 1 << 16; h = realloc(h, cap * sizeof *h); } h[n].a = a; h[n++].k = k; }
static void scan(int v) {
  n = 0; FILE *f = fopen(maps, "r"); char line[512]; static uint8_t buf[1 << 20]; int32_t smi = v * 2; double d = v;
  while (fgets(line, sizeof line, f)) {
    uint64_t s, e; char p[8]; if (sscanf(line, "%lx-%lx %7s", &s, &e, p) != 3 || p[0] != 'r' || p[1] != 'w' || p[3] != 'p') continue;
    for (uint64_t a = s; a < e; a += sizeof buf) {
      ssize_t r = pread(fd, buf, e - a < sizeof buf ? e - a : sizeof buf, a); if (r <= 0) continue;
      for (ssize_t i = 0; i + 4 <= r; i += 4) { int32_t x; memcpy(&x, buf + i, 4); if (x == smi) add(a + i, 0); else if (x == v) add(a + i, 1); if (!(i & 7) && i + 8 <= r) { double y; memcpy(&y, buf + i, 8); if (y == d && v) add(a + i, 2); } }
    }
  }
  fclose(f);
}
static void next(int v) {
  size_t m = 0;
  for (size_t i = 0; i < n; i++) { int32_t x; double y; int ok; if (h[i].k == 2) ok = pread(fd, &y, 8, h[i].a) == 8 && y == v; else ok = pread(fd, &x, 4, h[i].a) == 4 && x == (h[i].k ? v : v * 2); if (ok) h[m++] = h[i]; }
  n = m;
}
static void wr(int v) { for (size_t i = 0; i < n; i++) { int32_t x = h[i].k ? v : v * 2; double y = v; if (h[i].k == 2) pwrite(fd, &y, 8, h[i].a); else pwrite(fd, &x, 4, h[i].a); } }
int main(int c, char **v) {
  char p[64]; snprintf(p, 64, "/proc/%s/mem", v[1]); snprintf(maps, 64, "/proc/%s/maps", v[1]); fd = open(p, O_RDWR); if (c < 2 || fd < 0) { perror(p); return 1; }
  char cmd[16]; int x;
  while (scanf("%15s", cmd) == 1 && strcmp(cmd, "quit")) { if (scanf("%d", &x) != 1) break; if (*cmd == 's') scan(x); else if (*cmd == 'n') next(x); else wr(x); printf("%zu\n", n); fflush(stdout); }
}
