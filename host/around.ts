/** Functions and hooks of T3 Code that a mod named in "wraps". Built into the page around each of them, see seams/vite.ts. It imports nothing: T3 Code's modules import it while they load. */
type Any = (...input: never[]) => unknown;
export type Around = (original: Any) => Any;
const all = new Map<string, { readonly own: Any; now: Any }>(), asked = new Map<string, readonly Around[]>(), keys = new WeakMap<Any, string>();
const put = (own: Any, around: readonly Around[] = []) => around.reduce<Any>((inner, next) => next(inner), own);

/** Told once by each of them, which may be long after a mod asked: T3 Code loads some of its parts later. */
export function wrapped(key: string, given: Any, own: Any) { all.set(key, { own, now: put(own, asked.get(key)) }); keys.set(given, key); }
export const keyOf = (given: unknown) => (typeof given === "function" ? keys.get(given as Any) : undefined);
export function setAround(key: string, around: readonly Around[]) {
  const one = all.get(key);
  asked.set(key, around);
  if (one) one.now = put(one.own, around);
}
export const called = (key: string, input: unknown[]) => all.get(key)!.now(...(input as never[]));
/** The same under a hook's name, or the React Compiler would keep a hook's result. */
export const useCalled = called;
