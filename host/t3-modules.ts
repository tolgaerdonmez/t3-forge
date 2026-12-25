/** Written anew by every build, see seams/t3-modules.ts: T3 Code's modules by the names its own source uses. */
export const T3: Readonly<Record<string, () => Record<string, unknown> | Promise<Record<string, unknown>>>> = {};
/** Functions of T3 Code that mods can go around in this page. */
export const WRAPS: readonly string[] = [];
/** What mods asked for when the page was built, and this T3 Code doesn't have. */
export const GONE: readonly string[] = [];
