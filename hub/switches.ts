/** Every mod is on or off. Two that can't work together are never both on, and nobody but the reader decides between them. */
import fs from "node:fs";
import { type Manifest, SHARED, type SharedPlace } from "../shared/manifest.ts";
import type { Clash } from "../shared/protocol.ts";
import type { Home } from "./home.ts";

/** What two mods can't both have, read from mod.json. `id`: the name of its folder. */
export interface Claims extends Readonly<Record<SharedPlace, boolean>> { readonly id: string; readonly list: boolean; readonly conflicts: readonly string[] }
export interface Switch {
  readonly on: boolean;
  /** As they were last: a mod.json that is damaged for a moment gives nothing away. */
  readonly claims: Claims;
  /** It came, or was changed, and couldn't be on beside another one. The reader hasn't answered yet. */
  readonly asks?: true;
}
/** By key: the folder, as seen from the user's. `beside` and `start`: the one of those that are on that shows there. */
export interface Switches extends Readonly<Partial<Record<SharedPlace, string>>> { readonly mods: Readonly<Record<string, Switch>> }
/** In the order that counts when several come at once. `claims`: null when nobody can say. */
export type Present = ReadonlyMap<string, { readonly id: string; readonly claims: Claims | null }>;

export const claimsOf = (id: string, { places, conflicts = [] }: Pick<Manifest, "places" | "conflicts">): Claims => ({ id, list: places.list !== undefined, beside: places.beside !== undefined, start: places.start !== undefined, conflicts });
/** Why these two can't both be on. A shared place isn't a reason. */
export function clash(a: Claims, b: Claims): Clash["over"] | null {
  return a.id === b.id ? "name" : a.list && b.list ? "list" : a.conflicts.includes(b.id) || b.conflicts.includes(a.id) ? "named" : null;
}
const same = (a: Claims, b: Claims) => JSON.stringify(a) === JSON.stringify(b);

/** Who is on after mods came, went or changed. Whoever was on stays on; the one that came or changed gives in, and asks. */
export function settle({ mods: known, ...before }: Switches, present: Present): Switches {
  const next: Record<string, Switch> = { ...known }, on = new Map<string, Claims>();
  const admit = (key: string, claims: Claims) => {
    if ([...on.values()].some((other) => clash(claims, other) !== null)) { next[key] = { on: false, claims, asks: true }; return; }
    on.set(key, claims);
    next[key] = { on: true, claims };
  };
  const all = [...present].map(([key, { id, claims }]) => ({ key, was: Object.hasOwn(known, key) ? known[key] : undefined, claims: claims ?? (Object.hasOwn(known, key) ? known[key]!.claims : claimsOf(id, { places: {} })) }));
  for (const { key, was, claims } of all) if (was?.on && same(was.claims, claims)) admit(key, claims);
  for (const { key, was, claims } of all) if (was?.on && !same(was.claims, claims)) admit(key, claims);
  // One that asks comes on by itself when it no longer wants what the other has. When the other goes, it still waits for the answer: no list changes by surprise.
  for (const { key, was, claims } of all) if (was && !was.on) { if (was.asks && !same(was.claims, claims)) admit(key, claims); else next[key] = { ...was, claims }; }
  for (const { key, was, claims } of all) if (!was) admit(key, claims);
  // One that isn't here now has no place to come back to once another one has it. Then it asks like a new one.
  for (const [key, { on: wasOn, claims }] of Object.entries(known)) if (wasOn && !present.has(key) && [...on.values()].some((other) => clash(claims, other) !== null)) delete next[key];
  const shows = SHARED.flatMap((place) => { const able = [...on].filter(([, claims]) => claims[place]).map(([key]) => key), one = able.find((key) => key === before[place]) ?? able[0]; return one === undefined ? [] : [[place, one]]; });
  return { mods: next, ...Object.fromEntries(shows) };
}

/** The keys of those that would have to go off for this one. */
export const against = ({ mods }: Switches, present: Present, key: string, claims: Claims) =>
  Object.entries(mods).flatMap(([other, { on, claims: theirs }]) => { const over = other !== key && on && present.has(other) ? clash(claims, theirs) : null; return over ? [{ key: other, over }] : []; });

/** The reader's answer. `instead`: the others may go off for it. */
export function turn(switches: Switches, present: Present, key: string, claims: Claims, on: boolean, instead = false): Switches {
  const others = on ? against(switches, present, key, claims).map((one) => one.key) : [];
  const off = !on || (others.length > 0 && !instead);
  return settle({ ...switches, mods: { ...switches.mods, ...(off ? {} : Object.fromEntries(others.map((other) => [other, { on: false, claims: switches.mods[other]!.claims }]))), [key]: { on: !off, claims } } }, present);
}

export function readSwitches(home: Home): Switches {
  try {
    const { mods, ...shows } = JSON.parse(fs.readFileSync(home.switches, "utf8")) as { mods: Record<string, Partial<Switch> | null> } & Partial<Record<SharedPlace, unknown>>;
    const known = Object.entries(mods).flatMap(([key, one]): [string, Switch][] => {
      const { id, list, beside, start, conflicts } = one?.claims ?? ({} as Partial<Claims>);
      return typeof one?.on === "boolean" && typeof id === "string" ? [[key, { on: one.on, claims: { id, list: list === true, beside: beside === true, start: start === true, conflicts: Array.isArray(conflicts) ? conflicts : [] }, ...(one.asks === true ? { asks: true as const } : {}) }]] : [];
    });
    return { mods: Object.fromEntries(known), ...Object.fromEntries(SHARED.flatMap((place) => (typeof shows[place] === "string" ? [[place, shows[place]]] : []))) };
  } catch { return { mods: {} }; }
}
export function writeSwitches(home: Home, switches: Switches) {
  fs.writeFileSync(`${home.switches}.new`, `${JSON.stringify(switches, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(`${home.switches}.new`, home.switches);
}
