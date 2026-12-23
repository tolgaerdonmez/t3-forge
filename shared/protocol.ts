/** What the hub, the host in T3 Code's page, and a plugin's own page tell each other. */
import type { Manifest } from "./manifest.ts";

/** A short state a plugin shows without being open: a number in the sidebar, a line above the writing box. */
export interface Status {
  readonly count?: number;
  readonly line?: string;
  readonly action?: string;
  /** The same words in other languages of T3 Code: { de: { line: "…", action: "…" } }. */
  readonly languages?: Readonly<Record<string, { readonly line?: string; readonly action?: string }>>;
}

/** From whatever a plugin sent. It is drawn in T3 Code's own page, where a wrong shape would take our part of it down. */
export function cleanStatus(raw: unknown): Status {
  const given = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown, limit: number) => (typeof value === "string" && value !== "" ? value.slice(0, limit) : undefined);
  const count = typeof given.count === "number" || typeof given.count === "string" ? Number(given.count) : 0, line = text(given.line, 200), action = text(given.action, 30);
  const languages = Object.entries((typeof given.languages === "object" && given.languages) || {}).slice(0, 50).flatMap(([name, raw]) => {
    const words = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>, line = text(words.line, 200), action = text(words.action, 30);
    return line || action ? [[name, { ...(line ? { line } : {}), ...(action ? { action } : {}) }] as const] : [];
  });
  return { ...(Number.isFinite(count) && count > 0 ? { count: Math.floor(count) } : {}), ...(line ? { line } : {}), ...(action ? { action } : {}), ...(languages.length > 0 ? { languages: Object.fromEntries(languages) } : {}) };
}
/** Something with its words in the reader's language, as far as it brings them: "pt-BR", then "pt", then what it says itself. */
export function spoken<T extends { readonly languages?: Readonly<Record<string, object>> }>(thing: T, language: string): T {
  const words = thing.languages?.[language] ?? thing.languages?.[language.split("-")[0]!];
  return words ? { ...thing, ...words } : thing;
}

export interface PluginInfo extends Pick<Manifest, "title" | "icon" | "version" | "places" | "uses" | "languages"> {
  readonly id: string;
  /** Path of the plugin's files on the hub. It holds a secret of this plugin alone. */
  readonly base: string;
  readonly rights: readonly string[];
  /** Its server part hears about threads. */
  readonly follows?: boolean;
  readonly status?: Status;
  readonly error?: string;
}

export interface Connection {
  readonly hub: string;
  readonly key: string;
}

export interface ThreadRef {
  readonly environmentId: string;
  readonly threadId: string;
}

export const SECTIONS = ["pinned", "active", "working", "snoozed", "settled"] as const;
export type Section = (typeof SECTIONS)[number];

/** A thread as plugins see it. Part of the plugin API: change it only together with the API's version. */
export interface ThreadInfo extends ThreadRef {
  readonly id: string;
  readonly title: string;
  /** Markdown that names the thread and its machine. An agent with T3 Code's tools can read the thread by it, and T3 Code opens it with a click. */
  readonly link: string;
  readonly project: string | null;
  readonly section: Section;
  readonly status: "working" | "waiting-for-you" | "failed" | "idle";
  readonly group: string | null;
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

export interface Context {
  readonly theme: { readonly appearance: string; readonly variables: Readonly<Record<string, string>> };
  readonly input: unknown;
  readonly thread: ThreadRef | null;
  /** T3 Code's own language, like "en", "de" or "pt-BR". */
  readonly language: string;
}

/** What T3 Code draws inside a plugin's row, where the markup says data-t3="…". */
export const PARTS = ["title", "harness", "device", "time"] as const;

/** One thread in a list plugin's answer. Whatever it leaves out stays as T3 Code has it. */
export interface ListItem {
  readonly id: string;
  readonly under?: string | undefined;
  readonly section?: Section | undefined;
  readonly hidden?: boolean;
  readonly html?: string | undefined;
  readonly after?: string | undefined;
  readonly color?: string | undefined;
}
export interface ListControl {
  readonly id: string;
  readonly label: string;
  readonly options: Readonly<Record<string, string>>;
}

/** From a plugin's page or worker to the host. */
export type FromPlugin =
  | { readonly t3: "ready" }
  | { readonly t3: "height"; readonly value: number }
  | { readonly t3: "draft"; readonly value: unknown }
  | { readonly t3: "call"; readonly id: number; readonly method: string; readonly input: unknown }
  | { readonly t3: "list"; readonly value?: unknown; readonly error?: string };
/** From the host to a plugin's page or worker. */
export type ToPlugin =
  | { readonly t3: "context"; readonly value: Context; readonly draft?: unknown }
  | { readonly t3: "result"; readonly id: number; readonly value?: unknown; readonly error?: string }
  | { readonly t3: "threads"; readonly value: { readonly threads: readonly ThreadInfo[]; readonly view: Readonly<Record<string, unknown>>; readonly language: string } };
