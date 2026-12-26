// 우리가 실제로 의존하는 브라우저 함수가 진짜 네이티브인지 검사한다.
const fnToString = Function.prototype.toString;
const hasOwn = Object.prototype.hasOwnProperty;
const ownKeys = Reflect.ownKeys;
const call = Function.prototype.call.bind(Function.prototype.call);

/*! javascript-obfuscator:disable */
/** 함수의 실제 소스. 워커는 이것으로 자기 코드 전체를 해시한다 (fetch 불필요 → file:// 과 CSP 환경에서도 동작) */
export const sourceOf = (fn) => call(fnToString, fn);
// 스택 구조 검사는 V8(크롬 계열) 전용이다. 사파리/파이어폭스에서는 건너뛴다.
const V8 = (() => { try { null.x; } catch (e) { return /^Cannot read properties of null/.test(e.message); } })();
/** 구조화된 스택을 얻는다. 문자열을 고쳐 쓰는 위장은 여기서 걸린다. */
function frames(f) {
  const old = Object.getOwnPropertyDescriptor(Error, 'prepareStackTrace'), lim = Error.stackTraceLimit;
  if (old && (old.get || old.set || !old.configurable)) return null;
  const mine = (_, cs) => { const o = []; for (let i = 0; i < cs.length; i++) { const c = cs[i]; o[i] = { fn: c.getFunctionName(), url: c.getScriptNameOrSourceURL(), line: c.getLineNumber(), col: c.getColumnNumber(), ev: c.isEval() }; } return o; };
  let r = null;
  try {
    // 전역 Error 가 바꿔치기되지 않았는지: 엔진이 직접 던진 예외의 부모 생성자와 비교
    try { null.x; } catch (e) { if (Object.getPrototypeOf(Object.getPrototypeOf(e)) !== Error.prototype || Error.prototype.constructor !== Error || Object.getPrototypeOf(TypeError) !== Error || Object.getPrototypeOf(RangeError) !== Error) return null; }
    Error.stackTraceLimit = 50; Error.prepareStackTrace = mine;
    if (Object.getOwnPropertyDescriptor(Error, 'prepareStackTrace').value !== mine) return null;
    r = f();
  } catch { r = null; }
  Error.stackTraceLimit = lim; delete Error.prepareStackTrace; if (old) Error.prepareStackTrace = old.value;
  return Array.isArray(r) ? r : null;
}
export function toStringHooked() {
  if (!V8) return false;
  let a = null, b = null;
  const probe = () => { try { call(fnToString, null); } catch (e) { a = e.stack; } b = new Error('r').stack; return a; };
  if (!frames(probe) || !Array.isArray(b)) return true;
  // 진짜 네이티브라면 스택은 "toString 한 칸 + 우리 함수" 뿐이다
  return a.length !== b.length + 1 || a[0].fn !== 'toString' || a[0].url != null || a[1].line !== b[0].line || a[1].url !== b[0].url;
}
/** 표식이 있는 줄/칸이 원본 소스와 같은 위치에서 실행 중인가. 앞에 코드를 끼워 넣으면 어긋난다. */
export function displaced(source, make, mark) {
  if (!V8) return false;
  const f = frames(() => make().stack); if (!f) return true;
  const at = source.search(new RegExp('new Error\\((["\'`])' + mark + '\\1\\)')); if (at < 0) return true;
  const head = source.slice(0, at), nl = head.lastIndexOf('\n');
  return f[0].ev || f[0].url !== self.location.href || f[0].line !== head.split('\n').length || f[0].col !== at - nl;
}
export function hooked(fn, name, arity, isCtor = false) {
  if (typeof fn !== 'function') return true;
  const src = call(fnToString, fn);
  if (!V8) return !/^function [\w ]*\(\)\s*\{\s*\[native code\]\s*\}$/.test(src);
  if (src !== `function ${name}() { [native code] }`) return true;
  if (fn.name !== name || fn.length !== arity) return true;
  if (!isCtor && call(hasOwn, fn, 'prototype')) return true;
  return ownKeys(fn).some((k) => k !== 'length' && k !== 'name' && !isCtor);
}
export function firstHook(list) {
  if (toStringHooked()) return 'toString';
  for (const [get, name, arity, ctor] of list) { let f; try { f = get(); } catch { return name; } if (hooked(f, name, arity, ctor)) return name; }
  return null;
}
/*! javascript-obfuscator:enable */
const getter = (o, p) => Object.getOwnPropertyDescriptor(o, p)?.get;
export const commonNatives = () => [
  [() => Object.defineProperty, 'defineProperty', 3], [() => Object.getOwnPropertyDescriptor, 'getOwnPropertyDescriptor', 2], [() => Object.getPrototypeOf, 'getPrototypeOf', 1], [() => Reflect.ownKeys, 'ownKeys', 1], [() => Array.prototype.filter, 'filter', 1], [() => WeakMap.prototype.get, 'get', 1], [() => WeakMap.prototype.has, 'has', 1],
  [() => Performance.prototype.now, 'now', 0], [() => Date.now, 'now', 0], [() => self.setTimeout, 'setTimeout', 1],
  [() => self.Worker, 'Worker', 1, true], [() => Worker.prototype.postMessage, 'postMessage', 1],
  [() => self.Blob, 'Blob', 0, true], [() => URL.createObjectURL, 'createObjectURL', 1],
  [() => EventTarget.prototype.addEventListener, 'addEventListener', 2],
  [() => getter(MessageEvent.prototype, 'data'), 'get data', 0],
  [() => Crypto.prototype.getRandomValues, 'getRandomValues', 1],
  [() => self.Int32Array, 'Int32Array', 3, true], [() => Math.imul, 'imul', 2], [() => Math.random, 'random', 0],
  [() => Math.sin, 'sin', 1], [() => Math.sqrt, 'sqrt', 1], [() => Math.min, 'min', 2], [() => Math.round, 'round', 1], [() => Math.ceil, 'ceil', 1],
];
export const mainNatives = () => [
  ...commonNatives(), [() => Element.prototype.attachShadow, 'attachShadow', 1],
  [() => HTMLCanvasElement.prototype.transferControlToOffscreen, 'transferControlToOffscreen', 0],
  [() => Element.prototype.getBoundingClientRect, 'getBoundingClientRect', 0], [() => getter(PointerEvent.prototype, 'pointerType'), 'get pointerType', 0],
  ...(self.MediaDevices ? [[() => MediaDevices.prototype.enumerateDevices, 'enumerateDevices', 0]] : []),
  ...(self.BaseAudioContext ? [[() => getter(BaseAudioContext.prototype, 'currentTime'), 'get currentTime', 0]] : []),
  [() => getter(MouseEvent.prototype, 'clientX'), 'get clientX', 0], [() => getter(KeyboardEvent.prototype, 'code'), 'get code', 0],
];
export const workerNatives = () => [
  ...commonNatives(), [() => self.postMessage, 'postMessage', 1], [() => self.requestAnimationFrame, 'requestAnimationFrame', 1],
  ...(self.OffscreenCanvasRenderingContext2D ? [['arc', 5], ['fillRect', 4], ['fill', 0], ['drawImage', 3], ['fillText', 3], ['clip', 0], ['lineTo', 2]].map(([n, k]) => [() => OffscreenCanvasRenderingContext2D.prototype[n], n, k]) : []),
  ...(self.OffscreenCanvas ? [[() => OffscreenCanvas.prototype.getContext, 'getContext', 1]] : []),
];
