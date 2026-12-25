/** React's element maker with one look-up before it, so a mod can put its own around any component of T3 Code while the page runs. */
// @ts-nocheck
import * as React from "react/jsx-runtime";
export const Fragment = React.Fragment;
const instead = new Map<unknown, unknown>();
export const setInstead = (T3: unknown, own: unknown) => { if (own) instead.set(T3, own); else instead.delete(T3); };
export const jsx = (type, props, key) => React.jsx(instead.size > 0 ? (instead.get(type) ?? type) : type, props, key);
export const jsxs = (type, props, key) => React.jsxs(instead.size > 0 ? (instead.get(type) ?? type) : type, props, key);
