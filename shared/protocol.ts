/** What the hub, the host in T3 Code's page, and a plugin's own page tell each other. */
import type { Manifest } from "./manifest.ts";

/** A short state a plugin shows without being open: a number in the sidebar, a line above the writing box. */
export interface Status {
  readonly count?: number;
  readonly line?: string;
  readonly action?: string;
}

/** From whatever a plugin sent. It is drawn in T3 Code's own page, where a wrong shape would take our part of it down. */
export function cleanStatus(raw: unknown): Status {
  const given = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown, limit: number) => (typeof value === "string" && value !== "" ? value.slice(0, limit) : undefined);
  const count = typeof given.count === "number" || typeof given.count === "string" ? Number(given.count) : 0, line = text(given.line, 200), action = text(given.action, 30);
  return { ...(Number.isFinite(count) && count > 0 ? { count: Math.floor(count) } : {}), ...(line ? { line } : {}), ...(action ? { action } : {}) };
}

/** Somebody else's plugin that waits for the user's yes, and what they should know before. */
export interface Ask {
  readonly id: string;
  readonly title: string;
  readonly version: string;
  readonly source: string;
  readonly rights: readonly string[];
  /** Installed now. */
  readonly before?: { readonly version: string; readonly rights: readonly string[] };
  readonly warning: string;
  readonly checksum: string;
}

export interface PluginInfo extends Pick<Manifest, "title" | "icon" | "version" | "places" | "uses"> {
  readonly id: string;
  /** Path of the plugin's files on the hub. It holds a secret of this plugin alone. */
  readonly base: string;
  readonly rights: readonly string[];
  readonly status?: Status;
  readonly error?: string;
  /** Not a plugin yet. */
  readonly asks?: Ask;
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
  readonly project: string | null;
  readonly section: Section;
  readonly status: "working" | "waiting-for-you" | "failed" | "idle";
  readonly group: string | null;
  readonly pinned: boolean;
  readonly model: string | null;
  readonly branch: string | null;
  readonly createdAt: string;
  readonly askedAt: string | null;
}

export interface Context {
  readonly theme: { readonly appearance: string; readonly variables: Readonly<Record<string, string>> };
  readonly input: unknown;
  readonly thread: ThreadRef | null;
}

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
  | { readonly t3: "threads"; readonly value: { readonly threads: readonly ThreadInfo[]; readonly view: Readonly<Record<string, unknown>> } };
