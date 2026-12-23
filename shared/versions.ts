/** Below 0: `a` is older. "v0.2.0-nightly.3" comes before "v0.2.0". */
export function compareVersions(a: string, b: string): number {
  const [[baseA, preA], [baseB, preB]] = [a, b].map((one) => { const [, base = "", pre] = /^v?([\d.]+)(?:-(.+))?$/.exec(one) ?? []; return [base, pre] as const; }) as [readonly [string, string?], readonly [string, string?]];
  const byNumber = (x: string, y: string) => x.localeCompare(y, "en", { numeric: true });
  return byNumber(baseA, baseB) || (preA === preB ? 0 : preA === undefined ? 1 : preB === undefined ? -1 : byNumber(preA, preB));
}
