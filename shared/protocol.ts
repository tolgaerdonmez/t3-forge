/** What the hub, the host in T3 Code's page, and a mod's own page tell each other. */
import type { Manifest, Place, SharedPlace } from "./manifest.ts";

/** A newer version of this project. */
export interface ForgeNews {
  readonly version: string;
  /** The version of T3 Code it was made for, like "v0.1.18". */
  readonly t3: string;
  /** From its list of changes. */
  readonly changes: string;
  /** It was tried here and taken back. */
  readonly failed?: true;
  /** Its own checks failed on a T3 Code that the version before runs on. */
  readonly isFault?: true;
  /** What it printed then, shortened. Another program's words. */
  readonly cause?: string;
}
/** A newer version of a mod that can't be installed here. `needs`: the version of this project it wants, and whether there is one. */
export interface Blocked {
  readonly version: string;
  readonly why: string;
  readonly needs?: string;
  readonly isOut?: "yes" | "no" | "failed" | "unknown";
}

/** A short state a mod shows without being open: a number in the sidebar, a line above the writing box. */
export interface Status extends Line {
  readonly count?: number;
  /** By a thread's id: what stands above that thread's writing box instead of `line`. An empty one shows nothing there. */
  readonly threads?: Readonly<Record<string, Line>>;
}
export interface Line {
  readonly line?: string;
  readonly action?: string;
  /** The same words in other languages of T3 Code: { de: { line: "…", action: "…" } }. */
  readonly languages?: Readonly<Record<string, { readonly line?: string; readonly action?: string }>>;
  /** Something new that shows itself: the line unfolds for `seconds`, if the reader has this thread open when a new `id` comes. Needs "show-itself" in "uses". */
  readonly show?: { readonly id: string; readonly seconds: number };
}
const LEAST_SECONDS = 3, MOST_SECONDS = 300;
const MOST_LINES = 1000;

/** From whatever a mod sent. It is drawn in T3 Code's own page, where a wrong shape would take our part of it down. */
export function cleanStatus(raw: unknown): Status {
  const given = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown, limit: number) => (typeof value === "string" && value !== "" ? value.slice(0, limit) : undefined);
  const lineOf = (raw: unknown): Line => {
    const from = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>, line = text(from.line, 200), action = text(from.action, 30);
    return { ...(line ? { line } : {}), ...(action ? { action } : {}) };
  };
  const entries = (from: unknown, most: number) => (typeof from === "object" && from !== null ? Object.entries(from).slice(0, most) : []);
  /** With its other languages. */
  const spokenLine = (raw: unknown): Line => {
    const languages = entries((raw as { languages?: unknown } | null)?.languages, 50).map(([name, words]) => [name, lineOf(words)] as const).filter(([, words]) => Object.keys(words).length > 0);
    const show = (raw as { show?: { id?: unknown; seconds?: unknown } | null } | null)?.show, id = text(show?.id, 200), seconds = Number(show?.seconds);
    return {
      ...lineOf(raw), ...(languages.length > 0 ? { languages: Object.fromEntries(languages) } : {}),
      ...(id && Number.isFinite(seconds) && seconds > 0 ? { show: { id, seconds: Math.min(MOST_SECONDS, Math.max(LEAST_SECONDS, seconds)) } } : {}),
    };
  };
  const count = typeof given.count === "number" || typeof given.count === "string" ? Number(given.count) : 0;
  const threads = entries(given.threads, MOST_LINES).map(([id, line]) => [id, spokenLine(line)] as const);
  return { ...(Number.isFinite(count) && count > 0 ? { count: Math.floor(count) } : {}), ...spokenLine(given), ...(threads.length > 0 ? { threads: Object.fromEntries(threads) } : {}) };
}
/** Something with its words in the reader's language, as far as it brings them: "pt-BR", then "pt", then what it says itself. */
export function spoken<T extends { readonly languages?: Readonly<Record<string, object>> }>(thing: T, language: string): T {
  const words = thing.languages?.[language] ?? thing.languages?.[language.split("-")[0]!];
  return words ? { ...thing, ...words } : thing;
}

/** Somebody else's mod that waits for the user's yes, and what they should know before. */
export interface Ask {
  readonly id: string;
  readonly title: string;
  readonly version: string;
  readonly source: string;
  readonly rights: readonly string[];
  /** Installed now. */
  readonly before?: { readonly version: string; readonly rights: readonly string[] };
  readonly warning: string;
  /** Somebody else's, and it wants a program, the network, or full access. */
  readonly isRisky?: boolean;
  /** What others may want, too, see hub/switches.ts. */
  readonly places?: Manifest["places"];
  readonly conflicts?: readonly string[];
  readonly checksum: string;
  /** For an update: it isn't from where the installed one came. */
  readonly isElsewhere?: boolean;
  /** For an update: found by itself, so it doesn't stand in the sidebar. */
  readonly quiet?: boolean;
  /** For an update: what differs from the installed files. */
  readonly files?: readonly string[];
  /** The branch or tag it came from. */
  readonly ref?: string;
}

/** Where one came from, for people: the commit in seven letters. */
export const shortSource = (source: string) => source.replace(/#([0-9a-f]{7})[0-9a-f]{33}\b/, "#$1");
export interface ModInfo extends Pick<Manifest, "title" | "icon" | "version" | "places" | "uses" | "languages"> {
  readonly id: string;
  /** Path of the mod's files on the hub. It holds a secret of this mod alone. */
  readonly base: string;
  readonly rights: readonly string[];
  /** Its script runs in T3 Code's own page. */
  readonly access?: "full";
  /** Its server part hears about threads. */
  readonly follows?: boolean;
  /** Which folder it is, for the hub. */
  readonly key?: string;
  /** Installed, and from here. */
  readonly source?: string;
  /** It could show something there, and this one does: its title. */
  readonly behind?: Partial<Record<SharedPlace, string>>;
  readonly status?: Status;
  readonly error?: string;
  /** No mod: this project. */
  readonly forge?: { readonly version: string; readonly news: ForgeNews | null };
  /** A newer version of it can't come. */
  readonly blocked?: Blocked;
  /** Not a mod yet. */
  readonly asks?: Ask;
  /** Switched off: nothing of it runs or shows. `asks`: it couldn't be on, and the reader hasn't answered yet. */
  readonly off?: { readonly id: string; readonly asks: boolean };
  /** Those that are on and would have to go off for it. */
  readonly clashes?: readonly Clash[];
}
/** Two mods that can't be on together. */
export interface Clash {
  readonly key: string;
  readonly title: string;
  readonly over: "list" | "name" | "named";
  /** What goes with it. */
  readonly places: readonly Place[];
}

export interface Picture { readonly src: string; readonly name: string }
const MOST_PICTURES = 100;
/** From whatever a page sent. Only pictures it brings itself: an address elsewhere would tell somebody that it was looked at. */
export function cleanPictures(raw: unknown): { pictures: Picture[]; index: number } {
  const given = (typeof raw === "object" && raw !== null ? raw : {}) as { pictures?: unknown; index?: unknown };
  const pictures = (Array.isArray(given.pictures) ? given.pictures.slice(0, MOST_PICTURES) : []).map((one: { src?: unknown; name?: unknown } | null) => {
    if (typeof one?.src !== "string" || !/^data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,]/.test(one.src)) throw new Error("A picture needs a src that starts with data:image/");
    return { src: one.src, name: typeof one.name === "string" ? one.name.slice(0, 200) : "" };
  });
  if (pictures.length === 0) throw new Error("There is no picture to show");
  return { pictures, index: Math.min(pictures.length - 1, Math.max(0, Math.floor(Number(given.index) || 0))) };
}

/** What a line asks through T3 Code's writing box. */
export interface Question {
  /** Tells one question from another. What was written for one and not sent is there again when it comes back. */
  readonly key: string;
  /** How many of your answers ⌥1 to ⌥9 can choose from the box. */
  readonly options: number;
  /** Can be sent without a word, since an answer is chosen for example. */
  readonly ready: boolean;
  /** Shows T3 Code's button "Previous". */
  readonly back: boolean;
  /** "2/3" on the line. */
  readonly step: number;
  readonly steps: number;
}
/** From whatever a page sent. */
export function cleanQuestion(raw: unknown): Question {
  const given = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const whole = (value: unknown, least: number, most: number) => Math.min(most, Math.max(least, Math.floor(Number(value) || 0)));
  if (typeof given.key !== "string" || given.key === "") throw new Error("A question for the writing box needs a key");
  const steps = whole(given.steps, 1, 999);
  return { key: given.key.slice(0, 200), options: whole(given.options, 0, 9), ready: given.ready === true, back: given.back === true, step: whole(given.step, 1, steps), steps };
}

/** Where a mod's page may open its mod. */
export const OPEN_PLACES = ["panel", "page", "modal"] as const;
export type OpenPlace = (typeof OPEN_PLACES)[number];

export interface Connection {
  readonly hub: string;
  /** Empty in a browser: there the session in T3 Code opens the hub. */
  readonly key: string;
  /** Never sent to anybody: scripts for T3 Code's own page are signed with it. A browser gets them from where the page itself came. */
  readonly proof?: string;
  /** Where the project lies, for what the reader hands their agent. */
  readonly project?: string;
}

export interface ThreadRef {
  readonly environmentId: string;
  readonly threadId: string;
}

export const SECTIONS = ["pinned", "active", "working", "snoozed", "settled"] as const;
export type Section = (typeof SECTIONS)[number];

/** `name`: one of Lucide's icons. `color`: T3 Code's word for it, like "red". */
export type GroupIcon = { readonly kind: "lucide"; readonly name: string; readonly color: string } | { readonly kind: "emoji"; readonly emoji: string } | { readonly kind: "monogram"; readonly text: string; readonly color: string };
/** A thread as mods see it. Part of the mod API: change it only together with the API's version. */
export interface ThreadInfo extends ThreadRef {
  readonly id: string;
  readonly title: string;
  /** Markdown that names the thread and its machine. An agent with T3 Code's tools can read the thread by it, and T3 Code opens it with a click. */
  readonly link: string;
  readonly project: string | null;
  /** The sign the reader chose for the project. Null without one: then T3 Code shows a picture from the project's folder, or two letters. */
  readonly projectIcon: GroupIcon | null;
  readonly section: Section;
  readonly status: "working" | "waiting-for-you" | "failed" | "idle";
  /** Its agent finished, and the reader hasn't looked at it since. T3 Code marks it "Done". */
  readonly unseen: boolean;
  readonly group: string | null;
  /** The same on every computer, and also after the group got another name. */
  readonly groupId: string | null;
  /** Null, too, while the reader hasn't picked one. */
  readonly groupIcon: GroupIcon | null;
  readonly pinned: boolean;
  /** What runs it, by the name T3 Code shows, like "Claude". */
  readonly harness: string | null;
  readonly model: string | null;
  /** The computer it runs on, by the name T3 Code shows. */
  readonly device: string | null;
  readonly branch: string | null;
  /** Where its agent works: a worktree of its own, or the project's folder. Null for a thread on another computer. */
  readonly folder: string | null;
  /** The project's own folder. Null for a thread on another computer. */
  readonly projectFolder: string | null;
  /** The id of the thread whose agent started it, or it was forked from. */
  readonly parent: string | null;
  readonly createdAt: string;
  readonly askedAt: string | null;
  /** The last time something happened in it. */
  readonly activeAt: string | null;
}

/** What agents cost in a span of time, over all computers T3 Code is connected to. */
export interface Spend {
  readonly costUsd: number;
  readonly tokens: number;
  /** Everything sent to the models. */
  readonly inputTokens: number;
  /** How much of what was sent came from the models' cache. */
  readonly cachedTokens: number;
  readonly cacheSavedUsd: number;
  /** Some computers haven't answered, or can't. */
  readonly isPartial: boolean;
  readonly services: readonly { readonly service: string; readonly name: string; readonly costUsd: number; readonly tokens: number }[];
}
/** The limits of one service, like Claude. `service` is the same word as in Spend. */
export interface Limit {
  readonly service: string;
  readonly name: string;
  readonly windows: readonly { readonly id: string; readonly kind: "session" | "weekly" | "monthly" | "other"; readonly label: string; /** 0 to 100, over all accounts of that service. */ readonly usedPercent: number; /** How long it is. */ readonly minutes: number | null; /** The next time some of it comes back. */ readonly resetsAt: string | null }[];
}
export interface Usage {
  /** Since midnight where the reader is. Null: T3 Code can't say. */
  readonly today: Spend | null;
  /** The last seven days, today included. */
  readonly week: Spend | null;
  /** One for each service that tells its limits. */
  readonly limits: readonly Limit[];
}

export interface Context {
  readonly theme: { readonly appearance: string; readonly variables: Readonly<Record<string, string>> };
  readonly input: unknown;
  readonly thread: ThreadRef | null;
  /** T3 Code's own language, like "en", "de" or "pt-BR". */
  readonly language: string;
  /** T3 Code's narrow layout, where its own parts are a step larger. */
  readonly phone?: boolean;
  /** How the reader opened this mod last. `count` tells one time from the next. Null in a card. */
  readonly opened: (Opened & { readonly count: number }) | null;
}
export interface Opened {
  /** The thread whose line above the writing box was pressed; null from the sidebar. */
  readonly thread: ThreadRef | null;
  /** The reader pressed the button at the line's right, the one `action` names. */
  readonly action: boolean;
  /** It showed itself, for what came just now: the `id` of `show` in the status. The reader has pressed nothing. */
  readonly show?: string;
  /** The entry in the menu of a row that opened the settings, or what was pressed in the mod that opened this one. */
  readonly entry?: string;
}

/** What T3 Code draws inside a mod's row, where the markup says data-t3="…". */
export const PARTS = ["title", "project", "harness", "device", "time", "actions"] as const;

/** One thread in a list mod's answer. Whatever it leaves out stays as T3 Code has it. */
export interface ListItem {
  readonly id: string;
  readonly under?: string | undefined;
  readonly section?: Section | undefined;
  readonly hidden?: boolean;
  readonly html?: string | undefined;
  readonly after?: string | undefined;
  readonly color?: string | undefined;
  /** The reader can put it elsewhere among the others that are movable, by dragging, by Alt and the arrow keys, or in its menu. The mod hears of it in onMove. */
  readonly movable?: boolean;
  /** The reader can't settle, snooze or archive it here, in whatever way. Deleting asks first, and stays. */
  readonly stays?: boolean;
  /** Entries of its own in the menu of the row, after T3 Code's. */
  readonly menu?: readonly RowEntry[];
}
export interface RowEntry {
  readonly id: string;
  readonly label: string;
  /** Opens the mod's settings; their page hears in onOpen which entry of which thread it was. */
  readonly opens?: "settings";
}
/** A row stands elsewhere now: before one, and after another. Null: there is none on that side. All of them ids of threads. */
export interface Move { readonly id: string; readonly before: string | null; readonly after: string | null }
/** The room beside an answer, in pixels. T3 Code cuts a row at its end, and the lowest one, an answer of one line, is not quite 35 high. */
export const BESIDE = { width: 43, height: 34 } as const;
export interface ListControl {
  readonly id: string;
  readonly label: string;
  readonly options: Readonly<Record<string, string>>;
  /** False where no choice hides a thread, like an order. Otherwise the filter button is marked while the choice isn't the first one. */
  readonly marks?: boolean;
}

/** From a mod's page or worker to the host. */
export type FromMod =
  | { readonly t3: "ready" }
  | { readonly t3: "height"; readonly value: number }
  | { readonly t3: "draft"; readonly value: unknown }
  | { readonly t3: "escape" }
  | { readonly t3: "pressed" }
  /** The pointer moved or a wheel turned in a page that showed itself. */
  | { readonly t3: "moved" }
  /** The answer to the same question. */
  | { readonly t3: "keys" }
  /** Wants to hear a topic of its mod's server part from now on. */
  | { readonly t3: "listen"; readonly topic: string }
  /** The hub didn't take a call, and the page doesn't say so itself. */
  | { readonly t3: "lost" }
  /** What was written in T3 Code's writing box is dealt with, or why it isn't. */
  | { readonly t3: "taken"; readonly id: number; readonly error?: string }
  | { readonly t3: "call"; readonly id: number; readonly method: string; readonly input: unknown }
  /** `view`: choices the mod itself changed. */
  | { readonly t3: "list"; readonly value?: unknown; readonly view?: unknown; readonly error?: string };
/** A font file T3 Code brought along, and which letters it is for. */
export interface Font { readonly family: string; readonly data: ArrayBuffer; readonly weight: string; readonly style: string; readonly unicodeRange: string }
/** From the host to a mod's page or worker. */
export type ToMod =
  | { readonly t3: "context"; readonly value: Context; readonly draft?: unknown; readonly focus?: boolean; /** What is behind the page shows through it. */ readonly through?: boolean }
  | { readonly t3: "focus"; /** To where they were, not to the beginning. */ readonly back?: true }
  /** Did a press lead the keys to you? */
  | { readonly t3: "keys" }
  | { readonly t3: "fonts"; readonly fonts: readonly Font[] }
  | { readonly t3: "topic"; readonly topic: string; /** JSON, or nothing. */ readonly value: string }
  /** The writing box is the page's now, or T3 Code needs it itself. */
  | { readonly t3: "writing"; readonly has: boolean }
  | { readonly t3: "written"; readonly id: number; readonly key: string; readonly text: string }
  | { readonly t3: "choose"; readonly key: string; readonly index: number }
  | { readonly t3: "back" }
  /** `count` tells one from the next; the answer carries the last one it knows of. */
  | { readonly t3: "moved"; readonly value: Move; readonly count: number }
  | { readonly t3: "picked"; readonly entry: string; readonly thread: string }
  | { readonly t3: "result"; readonly id: number; readonly value?: unknown; readonly error?: string }
  | { readonly t3: "threads"; readonly value: { readonly threads: readonly ThreadInfo[]; readonly view: Readonly<Record<string, unknown>>; readonly language: string } };

/** The script of a mod with full access, made by the hub. */
export interface FullScript {
  /** T3 Code's modules it imports, and which names of each. What it takes as a whole stands there without names. */
  readonly needs: Readonly<Record<string, readonly string[]>>;
  /** Those it imports only when it needs them, with import(). */
  readonly later: readonly string[];
  /** T3 Code's calls to its server that it names. */
  readonly calls: readonly string[];
  readonly code: string;
}
