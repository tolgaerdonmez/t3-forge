import type { Blocked, ForgeNews } from "./protocol.ts";

/** Below 0: `a` is older. "v0.2.0-nightly.3" comes before "v0.2.0". */
export function compareVersions(a: string, b: string): number {
  const split = (one: string) => { const [, base = "", pre] = /^v?([\d.]+)(?:-(.+))?$/.exec(one) ?? []; return { base, pre }; }, x = split(a), y = split(b);
  const byNumber = (one: string, other: string) => one.localeCompare(other, "en", { numeric: true });
  return byNumber(x.base, y.base) || (x.pre === y.pre ? 0 : x.pre === undefined ? 1 : y.pre === undefined ? -1 : byNumber(x.pre, y.pre));
}

/** What a look at the mods' addresses left behind, seen from the version that is here now. One that came within reach is blocked no more. */
export function blockedNow(found: Readonly<Record<string, Omit<Blocked, "isOut">>> | undefined, own: string, forge: ForgeNews | null, wasAsked: boolean): Record<string, Blocked> {
  return Object.fromEntries(Object.entries(found ?? {}).flatMap(([id, one]): [string, Blocked][] => {
    if (one.needs === undefined) return [[id, one]];
    if (compareVersions(one.needs, own) <= 0) return [];
    return [[id, { ...one, isOut: forge && compareVersions(forge.version, one.needs) >= 0 ? (forge.failed ? "failed" : "yes") : wasAsked ? "no" : "unknown" }]];
  }));
}
