/** Below 0: `a` is older. "v0.2.0-nightly.3" comes before "v0.2.0". */
export function compareVersions(a: string, b: string): number {
  const split = (one: string) => { const [, base = "", pre] = /^v?([\d.]+)(?:-(.+))?$/.exec(one) ?? []; return { base, pre }; }, x = split(a), y = split(b);
  const byNumber = (one: string, other: string) => one.localeCompare(other, "en", { numeric: true });
  return byNumber(x.base, y.base) || (x.pre === y.pre ? 0 : x.pre === undefined ? 1 : y.pre === undefined ? -1 : byNumber(x.pre, y.pre));
}
