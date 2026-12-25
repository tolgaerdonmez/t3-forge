/** mod.json: what a mod is, where it appears, and what it uses. Checked by the hub, the host and the CLI alike. */
import { NAME } from "./brand.ts";
import ICONS from "./icons.json" with { type: "json" };
import { compareVersions } from "./versions.ts";

export const API = 1;

export const PLACES = {
  card: "a card inside a message",
  panel: "a tab in the panel beside the chat",
  modal: "a window in the middle",
  line: "what unfolds above the writing box",
  page: "a page of its own",
  start: "the page a phone shows first",
  top: "the top of the sidebar, above the threads",
  beside: "beside a thread's latest answer",
  list: "the thread list in the sidebar",
  settings: "settings, beside the thread list",
} as const;
export type Place = keyof typeof PLACES;
/** Places several mods may have at once, where only one shows. Whoever has it keeps it; the reader says otherwise. */
export const SHARED = ["beside", "start"] as const satisfies readonly Place[];
export type SharedPlace = (typeof SHARED)[number];
/** Places whose file only answers what to draw, and only one mod at a time is asked: see hub/switches.ts. The others are pages. */
export const SCRIPTS = ["list", "beside"] as const;
export type Script = (typeof SCRIPTS)[number];
const isScript = (place: string) => (SCRIPTS as readonly string[]).includes(place);

const USES = {
  threads: "reads your threads' names, states and folders",
  "open-thread": "opens threads",
  "send-messages": "sends messages to your agents, as if you had written them",
  "show-itself": "unfolds its line above the writing box for a moment when it has something new; it gets no keys by that",
  "writing-box": "takes the writing box while its line above it is open: what you send then goes to it instead of your agent",
  "open-mods": "opens the pages of your other mods you press on",
  usage: "reads what your agents cost and how much of your limits is left",
  "open-link": "opens web addresses you press on, which can carry data away",
} as const;

export interface Manifest {
  readonly api: typeof API;
  readonly title: string;
  /** The name of an icon from icons.json, or up to 8 characters that are shown as they are. */
  readonly icon: string;
  readonly version: string;
  readonly places: Partial<Record<Place, string>>;
  readonly server?: string;
  /** It runs in T3 Code's own page and can do there what the reader can. Without it a mod has pages of its own, shut in. */
  readonly access?: "full";
  /** The script of such a mod. */
  readonly main?: string;
  /** Functions and hooks of T3 Code it goes around, like "~/hooks/useTheme#useTheme". Components need no word here. */
  readonly wraps?: readonly string[];
  /** The oldest version of this project it works with, like ">=0.2". */
  readonly forge?: string;
  /** Keys of USES, or "network:<host>". */
  readonly uses: readonly string[];
  /** The names of mods that can't be on together with this one, where nobody could see it. Two with a "list" need no word here. */
  readonly conflicts?: readonly string[];
  /** The title in other languages of T3 Code: { "de": { "title": "…" } }. */
  readonly languages?: Readonly<Record<string, { readonly title: string }>>;
}

/** Characters that show nothing but change what is shown around them, in a terminal or in a line of text. */
const HIDES = /[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u;
/** Text from a stranger for a terminal: such characters become their codes. */
export const visible = (text: string) => text.replace(new RegExp(HIDES, "gu"), (char) => (char === "\n" || char === "\t" ? char : `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`));

/** Where a mod with full access draws with its own script instead of a page: "places": { "page": "main" }. */
const DRAWN = ["page", "start", "panel", "modal", "card", "top"] as const satisfies readonly Place[];
export const drawnBy = (file: string | undefined) => (file?.startsWith("@main/") ? (file.slice(6) as Place) : undefined);
const WRAP = /^~\/[\w./-]+#[A-Za-z_$][\w$]*$/;
const fitsWrap = (one: string) => WRAP.test(one) && isInnerPath(one.slice(2, one.indexOf("#")));

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const isModId = (id: string) => ID.test(id);
const HOST = /^network:([a-z0-9-]+\.)+[a-z]{2,}$/;
export const networkHosts = (manifest: Pick<Manifest, "uses">) =>
  manifest.uses.flatMap((use) => (use.startsWith("network:") ? [use.slice("network:".length)] : []));

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** A path inside the mod's own folder. */
export const isInnerPath = (value: unknown): value is string =>
  typeof value === "string" && /^[\w@][\w@./-]*$/.test(value) && !value.split("/").some((part) => part === ".." || part === "." || part === "");

export const NEEDS_NEWER = /^(?:mod\.json: )?it needs .+ or newer, and this is \S+$/;
/** A mod with full access wants something from T3 Code that this page was built without. The next `update` puts it in. */
export const wantsPage = (what: readonly string[]) => `It uses ${what.join(", ")}, which T3 Code's page gets when it is built anew`;
export const WANTS_PAGE = /which T3 Code's page gets when it is built anew/;
/** `ours`: the version that reads it, to say so when the mod needs a newer one. */
export function parseManifest(raw: unknown, ours?: string): { manifest: Manifest } | { problems: string[] } {
  if (!isRecord(raw)) return { problems: ["mod.json must hold an object"] };
  const problems: string[] = [];
  if (raw.forge !== undefined) {
    const oldest = typeof raw.forge === "string" ? /^>=(\d+\.\d+(?:\.\d+)?)$/.exec(raw.forge)?.[1] : undefined;
    if (oldest === undefined) problems.push('"forge" must be the oldest version it works with, like ">=0.2"');
    // Alone: whatever else is odd about it may be what the newer version knows.
    else if (ours !== undefined && compareVersions(oldest, ours) > 0) return { problems: [`it needs ${NAME} ${oldest} or newer, and this is ${ours}`] };
  }
  const text = (key: string, limit: number, value = raw[key]) => {
    if (typeof value === "string" && value.trim() !== "" && value.length <= limit && !HIDES.test(value)) return value;
    problems.push(`"${key}" must be a text of 1 to ${limit} characters, without control characters`);
    return "";
  };
  if (raw.api !== API) problems.push(`"api" must be ${API}, the version of the mod API this host speaks`);
  const title = text("title", 40), icon = text("icon", 40), version = text("version", 40);

  if (icon.length > 8 && !Object.hasOwn(ICONS, icon)) problems.push(`"icon" has no ${JSON.stringify(icon)}. docs/design.md lists the names`);

  const places: Partial<Record<Place, string>> = {};
  const { access, main, wraps } = raw, isFull = access === "full";
  if (access !== undefined && !isFull) problems.push('"access" can only be "full"');
  if (isFull !== (main !== undefined)) problems.push('"access": "full" and "main" belong together: main is the script that runs in T3 Code\'s page');
  if (main !== undefined && !(isInnerPath(main) && /\.[jt]sx?$/.test(main))) problems.push('"main" must be a .tsx, .ts, .jsx or .js file inside the mod\'s folder');
  if (wraps !== undefined && !(isFull && Array.isArray(wraps) && wraps.length <= 20 && wraps.every((one) => typeof one === "string" && fitsWrap(one)))) problems.push('"wraps" must be a list of at most 20 functions of T3 Code, like ["~/hooks/useTheme#useTheme"], in a mod with "access": "full"');
  if (isFull && raw.places === undefined) { /* It may only change what is there. */ }
  else if (!isRecord(raw.places) || Object.keys(raw.places).length === 0) problems.push(`"places" must name at least one of ${Object.keys(PLACES).join(", ")}`);
  else
    for (const [place, file] of Object.entries(raw.places)) {
      if (isFull && file === "main" && (DRAWN as readonly string[]).includes(place)) places[place as Place] = `@main/${place}`;
      else if (!Object.hasOwn(PLACES, place)) problems.push(`"places" has no ${JSON.stringify(place)}; it knows ${Object.keys(PLACES).join(", ")}`);
      else if (!isInnerPath(file) || !file.endsWith(isScript(place) ? ".js" : ".html"))
        problems.push(`"places.${place}" must be a ${isScript(place) ? ".js" : ".html"} file inside the mod's folder`);
      else places[place as Place] = file;
    }
  if (raw.server !== undefined && !(isInnerPath(raw.server) && /\.(js|mjs|ts|mts)$/.test(raw.server)))
    problems.push('"server" must be a .js or .ts file inside the mod\'s folder');

  const uses = raw.uses ?? [];
  if (!Array.isArray(uses)) problems.push('"uses" must be a list');
  else
    for (const use of uses)
      if (typeof use !== "string" || !(Object.hasOwn(USES, use) || HOST.test(use)))
        problems.push(`"uses" has no ${JSON.stringify(use)}; it knows ${Object.keys(USES).join(", ")} and network:<host>`);
  const { conflicts } = raw;
  if (conflicts !== undefined && !(Array.isArray(conflicts) && conflicts.length <= 20 && conflicts.every((one) => typeof one === "string" && isModId(one)))) problems.push('"conflicts" must be a list of at most 20 names of other mods, like ["inbox"]');
  const languages: Record<string, { title: string }> = {};
  if (raw.languages !== undefined && !isRecord(raw.languages)) problems.push('"languages" must be an object, like { "de": { "title": "…" } }');
  else
    for (const [name, words] of Object.entries(raw.languages ?? {})) {
      if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(name)) problems.push(`"languages" has ${JSON.stringify(name)}, which is no language like "de" or "pt-BR"`);
      else if (!isRecord(words) || Object.keys(words).some((key) => key !== "title")) problems.push(`"languages.${name}" may hold only a "title"`);
      else languages[name] = { title: text(`languages.${name}.title`, 40, words.title) };
    }
  const known = Object.keys(raw).filter((key) => !["$schema", "api", "title", "icon", "version", "places", "server", "access", "main", "wraps", "forge", "uses", "conflicts", "languages"].includes(key));
  if (known.length > 0) problems.push(`unknown: ${known.map((key) => JSON.stringify(key)).join(", ")}`);

  if (problems.length > 0) return { problems };
  return { manifest: { api: API, title, icon, version, places, uses: uses as string[], ...(raw.server === undefined ? {} : { server: raw.server as string }), ...(isFull ? { access: "full" as const, main: main as string, wraps: (wraps ?? []) as string[] } : {}), ...(raw.forge === undefined ? {} : { forge: raw.forge as string }), ...(conflicts === undefined ? {} : { conflicts: conflicts as string[] }), ...(raw.languages === undefined ? {} : { languages }) } };
}

/** What a mod with 0.2-only parts lacks when it doesn't name this version as its oldest. Null when it does. */
export function missingForge(manifest: Pick<Manifest, "access" | "main" | "wraps" | "forge">): string | null {
  if (manifest.access !== "full" && manifest.main === undefined && manifest.wraps === undefined) return null;
  const oldest = /^>=(\d+\.\d+(?:\.\d+)?)$/.exec(manifest.forge ?? "")?.[1];
  if (oldest !== undefined && compareVersions(oldest, "0.2") >= 0) return null;
  return manifest.forge === undefined
    ? `"forge": ">=0.2" is missing: older ${NAME} versions won't know what to do with a full-access mod`
    : `"forge" must be ">=0.2" or higher: older ${NAME} versions won't know what to do with a full-access mod`;
}

/** What a user agrees to, in words. The strongest rights come first. */
export function describeRights(manifest: Pick<Manifest, "uses" | "places" | "server" | "access">): string[] {
  return [
    ...(manifest.access ? ["can do everything that you can do in T3 Code, and with it on this computer"] : []),
    ...(manifest.server ? ["runs a program on this computer with all your rights"] : []),
    ...networkHosts(manifest).map((host) => `talks to ${host}`),
    ...(manifest.places.list ? ["reads and rearranges the thread list"] : []),
    ...(manifest.places.beside ? ["reads the names and states of the threads you open, and draws beside their answers"] : []),
    ...(manifest.places.start ? ["can be the first page your phone shows"] : []),
    ...manifest.uses.flatMap((use) => (Object.hasOwn(USES, use) ? [USES[use as keyof typeof USES]] : [])),
  ];
}
/** What a user should know before the yes, whatever the mod says about itself. */
export function warning(manifest: Pick<Manifest, "uses" | "places" | "server" | "access">): string {
  if (manifest.access) return "It runs inside T3 Code itself, with nothing between it and your threads, agents, files and accounts there. Install it only if you trust who wrote it.";
  if (manifest.server) return "Its program can do everything you can do on this computer. Have all of it read first.";
  if (manifest.uses.includes("threads") || manifest.places.list || manifest.places.beside) return "It sees your threads' names, and can get them out to others whatever it asks for here. Have its files read first.";
  if (manifest.uses.includes("usage")) return "It sees what your agents cost and how much of your limits is left, and can get that out to others whatever it asks for here. Have its files read first.";
  return "It sees which thread is open, what an agent hands a card, and what you type into it, and can get that out to others.";
}

/** What a reader misses while a mod is off. */
const GONE: Record<Place, string> = { list: "its list", beside: "its drawings beside answers", top: "what it shows above the threads", panel: "its panel", page: "its page", start: "its start page", modal: "its window", line: "its line", card: "its cards", settings: "" };
export const goneWith = (places: readonly Place[]) => { const all = places.map((place) => GONE[place]).filter(Boolean), last = all.at(-1); return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${last}` : (last ?? "all it shows"); };
/** Why another one can't be on beside this one. */
export const OVER = { list: (title: string) => `“${title}” draws the thread list already, and only one can`, name: (title: string) => `“${title}” has the same name already, and the two would share their data`, named: (title: string) => `“${title}” and this one don't work together, says one of them` } as const;
