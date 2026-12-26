/** The mod API, version 1. What is declared here keeps working while mod.json says "api": 1. */
import type { Context, Limit, Line, ListControl, ListItem, Move, Opened, Picture, Question, RowEntry, Spend, Status, ThreadInfo, ThreadRef, Usage } from "../shared/protocol.ts";
export type { Context, Limit, Line, ListControl, ListItem, Move, Opened, Picture, Question, RowEntry, Spend, Status, ThreadInfo, ThreadRef, Usage };

/** Talks to the mod's own server part. */
export interface ServerLink {
  /** Runs a function the server part returned. One that isn't taken within 6 seconds is never run and fails with a "NotSentError". */
  call(name: string, input?: unknown): Promise<any>;
  /** Hears a topic the server part sends. The last value arrives at once. Returns a function that stops it. */
  on(topic: string, watch: (value: any) => void): () => void;
}

export interface WritingAnswers {
  /** Whether you have the box. Without it, T3 Code asks something itself: show a field of your own. */
  change?(has: boolean): void;
  /** What the reader sent, once your promise is done the box is empty. If it fails the words stay. */
  send(text: string, key: string): unknown;
  choose?(index: number, key: string): void;
  back?(): void;
}

/** `t3` in a card, panel or page. Load it first: <script src="@page.js"></script> */
export interface PageApi extends ServerLink {
  readonly api: 1;
  /** A card's "input" from the message; null elsewhere. */
  readonly input: any;
  /** The thread that is open in T3 Code, or null. */
  readonly thread: ThreadRef | null;
  /** T3 Code's own language, like "en", "de" or "pt-BR". Changes reach onContext. */
  readonly language: string;
  /** Theme, input, language or open thread, now and after every change. T3 Code's colors are set as CSS variables before. */
  onContext(watch: (context: Context) => void): () => void;
  /** Runs when the reader opens the mod, also when it was open already. If that was before this page loaded, right away. Never in a card. */
  onOpen(watch: (opened: Opened) => void): () => void;
  threads: {
    /** Needs "threads" in "uses". */
    list(): Promise<ThreadInfo[]>;
    /** Needs "open-thread" in "uses". */
    open(thread: ThreadRef): Promise<void>;
    /** Writes to its agent as the reader would, after what it is doing now. Only on a press of the reader in your page, one message for each thread and press. Needs "send-messages" in "uses". */
    send(thread: ThreadRef, text: string): Promise<void>;
  };
  /** T3 Code's writing box, for a `line` file while it is unfolded. Needs "writing-box" in "uses". */
  writingBox: {
    /** Asks for the box, or tells what changed; null gives it back. It is yours once `change(true)` comes. */
    take(question: { readonly key: string } & Partial<Question> | null, answers?: WritingAnswers): Promise<void>;
    /** Puts the keys there. Only right after a press in your page. */
    focus(): Promise<void>;
    /** For Enter in your page: sends if nothing is written and the question is ready, else puts the keys into the box. Only right after a press in your page. */
    send(): Promise<void>;
  };
  /** What agents cost today and in the last seven days, and how much of the limits is used, as far as T3 Code knows. Ask again every minute at most; costs are read anew every three, and only while T3 Code's window is seen. Needs "usage" in "uses". */
  usage(): Promise<Usage>;
  /** Opens a web address in T3 Code's browser, or in the system's where it has none. Only right after the reader pressed something in your page. Needs "open-link" in "uses". */
  openLink(url: string): Promise<void>;
  /** Without a file for that place, the nearest one opens. */
  open(place: "panel" | "page" | "modal"): Promise<void>;
  /** Opens another mod, which hears `thread` in its `t3.onOpen` as if its line there had been pressed. Only right after a press in your page. Needs "open-mods" in "uses". */
  open(place: "panel" | "page" | "modal", other: { mod: string; thread?: ThreadRef | null; entry?: string }): Promise<void>;
  /** Closes the window, tab or page this is shown in. Does nothing in a card. */
  close(): Promise<void>;
  /** Shows pictures large, over the whole window, with zoom and the way to the next. Each src is a data:image/… address. */
  pictures(pictures: readonly Picture[], index?: number): Promise<void>;
  /** For mods without a server part. */
  status(status: Status): Promise<void>;
}

/** `t3` in a list file, and in the one for `beside`. */
export interface ListApi extends ServerLink {
  readonly api: 1;
  /** T3 Code's own language, like "en", "de" or "pt-BR". list() or beside() runs again when it changes. */
  readonly language: string;
  /** Asks list() or beside() again, after the mod's own data changed. */
  refresh(): void;
}
/** What a list file exports as default. */
export interface ListMod {
  /** Menus in T3 Code's filter button, beside the search. The user's choice comes back as view[id]. Read again with every list(), so a getter can follow the language. */
  controls?: ListControl[];
  /**
   * Gets T3 Code's own list and returns what should differ. A thread that isn't in the answer stays as it is.
   * In `html`, data-toggle="name" on an element flips view[name]; it stays flipped after a restart.
   * data-t3="title", "project", "harness", "device", "time" or "actions" marks the place where T3 Code draws its own: see docs/mods.md.
   */
  list(threads: ThreadInfo[], view: Record<string, unknown>): ListItem[];
  /**
   * Optional: where T3 Code's thread jump shortcuts (thread.jump.1..9) lead while this mod arranges the list. Up to nine
   * thread ids from threads, in displayed order. A number with no entry here (or on an older host) keeps T3 Code's own jump.
   * Rows that are not named show no jump hint; named rows show T3 Code's bound shortcut.
   */
  jumps?(threads: ThreadInfo[], view: Record<string, unknown>): string[];
  /**
   * The reader moved a row that is `movable`. Keep the order yourself; list() runs right after, and has to answer in it.
   * What it returns chooses in your own menus: { sort: "mine" }.
   */
  onMove?(move: Move, view: Record<string, unknown>): Record<string, string> | void;
  /** The reader chose an entry of `menu` on the row of this thread. What it returns chooses in your menus, too. */
  onMenu?(entry: string, id: string, view: Record<string, unknown>): Record<string, string> | void;
}

/** What the file for `beside` exports as default. Its `t3` is the same as a list file's. */
export interface BesideMod {
  /**
   * Runs for every thread whose chat is open, now and when something about it changes. Returns markup that stands beside its latest answer,
   * 43 pixels wide and at most 34 high; nothing leaves this chat as T3 Code has it.
   */
  beside(thread: ThreadInfo): string | null | undefined;
}

/** What a server part's default function gets. It returns the functions that call() reaches. */
export interface ServerApi {
  /** The mod's own folder for data. It stays when the mod is updated. */
  dataDir: string;
  send(topic: string, value: unknown): void;
  status(status: Status): void;
  /** Runs `changed` once now and again after changes in a file or folder. */
  watch(target: string, changed: () => void): () => void;
  /**
   * Hears T3 Code's threads, now and after changes, at most once a second: those of every project, of the settled ones the last 200,
   * and those agents started under others. Quiet until T3 Code's window is open. Needs "threads" in "uses".
   */
  threads(changed: (threads: ThreadInfo[]) => void): void;
}
export type ServerPart = (t3: ServerApi) => Record<string, (input: any) => unknown> | void | Promise<Record<string, (input: any) => unknown> | void>;

declare global {
  interface Window { t3: PageApi }
}
export type { GroupIcon } from "../shared/protocol.ts";
