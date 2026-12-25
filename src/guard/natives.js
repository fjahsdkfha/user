// 우리가 실제로 의존하는 브라우저 함수가 진짜 네이티브인지 검사한다.
const fnToString = Function.prototype.toString;
const hasOwn = Object.prototype.hasOwnProperty;
const ownKeys = Reflect.ownKeys;
const call = Function.prototype.call.bind(Function.prototype.call);

export function toStringHooked() {
  try { call(fnToString, null); return true; } catch (e) {
    // 진짜 toString 이면 스택 = [toString, (call), 이 함수]. 프록시/래퍼면 프레임이 더 낀다.
    const lines = String(e.stack).split('\n').slice(1);
    return e.constructor !== TypeError || !/\btoString \(<anonymous>\)/.test(lines[0] || '') || /Reflect\.|Proxy|Object\.apply/.test(lines.slice(0, 4).join());
  }
}
export function hooked(fn, name, isCtor = false) {
  if (typeof fn !== 'function') return true;
  if (call(fnToString, fn) !== `function ${name}() { [native code] }`) return true;
  if (fn.name !== name) return true;
  if (!isCtor && call(hasOwn, fn, 'prototype')) return true;
  return ownKeys(fn).some((k) => k !== 'length' && k !== 'name' && !isCtor);
}
export function firstHook(list) {
  if (toStringHooked()) return 'toString';
  for (const [get, name, ctor] of list) { let f; try { f = get(); } catch { return name; } if (hooked(f, name, ctor)) return name; }
  return null;
}
const getter = (o, p) => Object.getOwnPropertyDescriptor(o, p)?.get;
export const commonNatives = () => [
  [() => Performance.prototype.now, 'now'], [() => Date.now, 'now'], [() => self.setTimeout, 'setTimeout'],
  [() => self.Worker, 'Worker', true], [() => Worker.prototype.postMessage, 'postMessage'],
  [() => self.Blob, 'Blob', true], [() => URL.createObjectURL, 'createObjectURL'],
  [() => EventTarget.prototype.addEventListener, 'addEventListener'],
  [() => getter(MessageEvent.prototype, 'data'), 'get data'],
  [() => Crypto.prototype.getRandomValues, 'getRandomValues'], [() => self.fetch, 'fetch'], [() => Response.prototype.text, 'text'],
  [() => self.Int32Array, 'Int32Array', true], [() => Math.imul, 'imul'], [() => Math.random, 'random'],
  [() => Math.sin, 'sin'], [() => Math.sqrt, 'sqrt'], [() => Math.min, 'min'], [() => Math.round, 'round'], [() => Math.ceil, 'ceil'],
];
export const mainNatives = () => [
  ...commonNatives(), [() => Element.prototype.attachShadow, 'attachShadow'],
  [() => HTMLCanvasElement.prototype.transferControlToOffscreen, 'transferControlToOffscreen'],
  [() => Element.prototype.getBoundingClientRect, 'getBoundingClientRect'],
  [() => getter(MouseEvent.prototype, 'clientX'), 'get clientX'], [() => getter(KeyboardEvent.prototype, 'code'), 'get code'],
];
export const workerNatives = () => [
  ...commonNatives(), [() => self.postMessage, 'postMessage'], [() => self.requestAnimationFrame, 'requestAnimationFrame'],
  ...(self.OffscreenCanvasRenderingContext2D ? ['arc', 'fillRect', 'fill', 'drawImage', 'fillText', 'clip', 'lineTo'].map((n) => [() => OffscreenCanvasRenderingContext2D.prototype[n], n]) : []),
  ...(self.OffscreenCanvas ? [[() => OffscreenCanvas.prototype.getContext, 'getContext']] : []),
];
