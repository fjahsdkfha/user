// HalfSipHash-2-4 (64bit 출력). 동기식이고 빨라서 매 메시지에 쓸 수 있다.
// 주의: 키가 클라이언트 안에 있으므로 "비밀"이 아니라 "분석 비용"일 뿐이다.
const rotl = (x, b) => (x << b) | (x >>> (32 - b));
export function mac(key, words) {
  let v0 = key[0] | 0, v1 = (key[1] ^ 0xee) | 0, v2 = (0x6c796765 ^ key[0]) | 0, v3 = (0x74656462 ^ key[1]) | 0;
  const round = () => {
    v0 = (v0 + v1) | 0; v1 = rotl(v1, 5) ^ v0; v0 = rotl(v0, 16);
    v2 = (v2 + v3) | 0; v3 = rotl(v3, 8) ^ v2;
    v0 = (v0 + v3) | 0; v3 = rotl(v3, 7) ^ v0;
    v2 = (v2 + v1) | 0; v1 = rotl(v1, 13) ^ v2; v2 = rotl(v2, 16);
  };
  const n = words.length;
  for (let i = 0; i < n; i++) { const m = words[i] | 0; v3 ^= m; round(); round(); v0 ^= m; }
  v3 ^= n; round(); round(); v0 ^= n;
  v2 ^= 0xee; round(); round(); round(); round();
  const lo = (v1 ^ v3) | 0;
  v1 ^= 0xdd; round(); round(); round(); round();
  return [lo, (v1 ^ v3) | 0];
}
export const macEq = (a, b) => !!a && !!b && ((a[0] ^ b[0]) | (a[1] ^ b[1])) === 0;
export function hashText(key, text) {
  const w = new Int32Array(Math.ceil(text.length / 2));
  for (let i = 0; i < text.length; i++) w[i >> 1] |= (text.charCodeAt(i) & 0xffff) << ((i & 1) * 16);
  return mac(key, w);
}
