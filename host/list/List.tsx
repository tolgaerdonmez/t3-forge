/** Runs the list plugin and draws its rows. */
import { type ComponentProps, type ComponentType, type CSSProperties, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { resolveThreadProviderStack } from "@t3tools/client-runtime/state/models";
import { useLanguage } from "../language.ts";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { sidebarProviderEntriesAtom } from "~/components/Sidebar";
import { RelativeTimeLabel, SidebarProviderStack, type SidebarThreadRow } from "~/components/sidebar/SidebarThreadRow";
import { contextMenuSourceOf } from "~/contextMenuSource";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "~/components/ui/select";
import { useProjects } from "~/state/entities";
import { useEnvironmentIdentities } from "~/state/environments";
import type { FromPlugin, ListItem, PluginInfo, ToPlugin } from "../../shared/protocol.ts";
import { address, useHub } from "../hub.ts";
import { listedThreads } from "../threads.ts";
import { readAnswer, threadKey } from "./arrange.ts";
import { asksFor, Markup, type Part } from "./Markup.tsx";
import { SettingsButton } from "./Settings.tsx";
import { flipView, setList, setView, useDepth, useItem, useList, useView, watchThreads } from "./state.ts";

/** One plugin arranges the list: the first by name. */
const useListPlugin = () => useHub().plugins.find((one) => one.places.list !== undefined);
export function ListPlugin() {
  const { revision } = useHub(), plugin = useListPlugin();
  // A new key per edit: a version that hung stays off until the plugin changes.
  return plugin ? <Runner key={`${plugin.id}:${revision[plugin.id] ?? 0}`} plugin={plugin} /> : null;
}

const ANSWER_LIMIT_MS = 3000;
function Runner({ plugin }: { plugin: PluginInfo }) {
  const view = useView(), projects = useProjects(), devices = useEnvironmentIdentities(), harnesses = useAtomValue(sidebarProviderEntriesAtom), language = useLanguage();
  const frame = useRef<HTMLIFrameElement>(null);
  const [failed, setFailed] = useState(false);
  const { id, base } = plugin, file = plugin.places.list!;
  const ask = useRef(() => {});

  useEffect(() => {
    let sent = "", known = new Set<string>(), late: ReturnType<typeof setTimeout> | undefined, soon: ReturnType<typeof setTimeout> | undefined, ready = false;
    const fail = (error: string) => {
      console.error(`[plugins] ${id}: ${error}`);
      setList(null);
      setList({ error: `${id}: ${error}` });
      setFailed(true);
    };
    const send = () => {
      if (!ready) return;
      const threads = listedThreads(), value = JSON.stringify({ threads, ...now.current });
      if (value === sent) return;
      sent = value;
      known = new Set(threads.map((thread) => thread.id));
      frame.current?.contentWindow?.postMessage({ t3: "threads", value: JSON.parse(value) } satisfies ToPlugin, "*");
      late ??= setTimeout(() => fail(`no answer in ${ANSWER_LIMIT_MS / 1000} seconds`), ANSWER_LIMIT_MS);
    };
    ask.current = send;
    // Threads change many times a second while agents work.
    const stopWatching = watchThreads(() => { soon ??= setTimeout(() => { soon = undefined; send(); }, 200); });
    const listen = (event: MessageEvent<FromPlugin>) => {
      if (!frame.current || event.source !== frame.current.contentWindow || typeof event.data !== "object") return;
      if (event.data.t3 === "ready") { ready = true; send(); }
      if (event.data.t3 !== "list") return;
      clearTimeout(late); late = undefined;
      if (event.data.error !== undefined) fail(event.data.error);
      else setList({ ...readAnswer(event.data.value, known), error: null });
    };
    window.addEventListener("message", listen);
    return () => { stopWatching(); clearTimeout(soon); clearTimeout(late); window.removeEventListener("message", listen); };
  }, [id]);
  const now = useRef({ view, language });
  useEffect(() => { now.current = { view, language }; ask.current(); }, [view, language, projects, devices, harnesses]);
  useEffect(() => () => setList(null), []);
  useEffect(() => {
    void fetch(address({ ...plugin, base }, file.replace(/\.js$/, ".css"))).then(async (response) => setList({ css: response.ok ? await response.text() : "" })).catch(() => {});
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [base, file]);
  return failed ? null : <iframe ref={frame} hidden data-plugin-list={id} title={`${plugin.title}, thread list`} sandbox="allow-scripts" src={address(plugin, `@list.html?file=${encodeURIComponent(file)}`)} />;
}

/** data-toggle="name" in a plugin's markup flips view[name]. */
function toggled(event: MouseEvent): boolean {
  const hit = event.nativeEvent.composedPath().find((node): node is HTMLElement => node instanceof HTMLElement && node.dataset.toggle !== undefined);
  if (!hit) return false;
  event.preventDefault();
  event.stopPropagation();
  flipView(hit.dataset.toggle!);
  return true;
}

export type RowProps = ComponentProps<typeof SidebarThreadRow>;
const INDENT = 14;
const isColor = (color: string | undefined): color is string => color !== undefined && CSS.supports("color", color);

export function PluginRow({ T3, props }: { T3: ComponentType<RowProps>; props: RowProps }) {
  const id = threadKey(props.thread), item = useItem(id), depth = useDepth(id), arranged = useList().items.size > 0;
  // Dragging would save an order on the server that means nothing while a plugin orders the list.
  const { sortable } = props;
  const still = useMemo(() => (arranged && sortable ? { ...sortable, listeners: undefined } : sortable), [arranged, sortable]);
  if (props.preview) return <T3 {...props} />;
  const indent = depth * INDENT, bar = isColor(item.color) ? `inset 2px 0 0 ${item.color}` : undefined;
  if (item.html !== undefined)
    return <OwnRow {...props} sortable={still} html={item.html} style={{ marginInlineStart: indent, ...(bar ? { boxShadow: bar } : {}) }} />;
  return (
    <>
      <T3 {...props} sortable={still} />
      {item.after !== undefined ? <li role="presentation" className="list-none" style={{ marginInlineStart: indent }} onClick={toggled}><Markup html={item.after} /></li> : null}
      {indent > 0 || bar ? <style>{`li[data-thread-item="${CSS.escape(id)}"]{margin-inline-start:${indent}px;${bar ? `box-shadow:${bar};` : ""}}`}</style> : null}
    </>
  );
}

/** T3 Code's rename field, in the plugin's title: in its letters and exactly as high, so nothing moves. */
function TitleField({ props, style }: { props: RowProps; style?: CSSProperties }) {
  const ref = { environmentId: props.thread.environmentId, threadId: props.thread.id };
  // Enter and Escape take the field away, and the blur that comes with it must not save again.
  const settled = useRef(false);
  return (
    <input
      autoFocus value={props.renamingTitle} dir="auto" aria-label="Thread title" data-plugin-title=""
      onChange={(event) => props.onRenameTitleChange(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => { if (!settled.current) props.onCommitRename(ref, props.renamingTitle); }}
      onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        // A key that only ends a composed character, as in Japanese.
        if (event.nativeEvent.isComposing || event.keyCode === 229 || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        settled.current = true;
        if (event.key === "Enter") props.onCommitRename(ref, props.renamingTitle); else props.onCancelRename();
      }}
      style={{ display: "block", boxSizing: "border-box", width: "100%", minWidth: 0, height: "1lh", margin: 0, padding: "0 4px", border: 0, borderRadius: 4, outline: 0, font: "inherit", letterSpacing: "inherit", color: "var(--card-foreground)", background: "var(--card)", boxShadow: "inset 0 0 0 1px var(--foreground)", ...style }}
    />
  );
}
/** What T3 Code draws in the places the plugin named. A part it has nothing for keeps what the plugin wrote there. */
function partsOf(props: RowProps, html: string): Partial<Record<Part, ReactNode>> {
  const { thread, environmentLabel, providerEntryByInstanceId } = props, harness = providerEntryByInstanceId.get(resolveThreadProviderStack(thread).at(-1)!), at = resolveThreadActivityTimestamp(thread);
  return {
    ...(props.isRenaming && asksFor(html, "title") ? { title: <TitleField props={props} /> } : {}),
    ...(harness && asksFor(html, "harness") ? { harness: <span role="img" aria-label={harness.displayName} title={harness.displayName} className="inline-flex shrink-0 items-center"><SidebarProviderStack thread={thread} providerEntryByInstanceId={providerEntryByInstanceId} /></span> } : {}),
    ...(environmentLabel !== null && asksFor(html, "device") ? { device: <span role="img" aria-label={environmentLabel} title={environmentLabel} className="inline-flex shrink-0 items-center"><EnvironmentMachineIcon aria-hidden kind={props.environmentMachine} className="size-3.5 shrink-0 text-icon-muted" /></span> } : {}),
    ...(at !== null && asksFor(html, "time") ? { time: <RelativeTimeLabel timestamp={at} /> } : {}),
  };
}

/** The plugin's drawing in T3 Code's row. Open, select, menu, rename, keyboard and scrolling into view stay T3 Code's. */
function OwnRow({ html, style, ...props }: RowProps & { html: NonNullable<ListItem["html"]>; style: CSSProperties }) {
  const id = threadKey(props.thread), ref = { environmentId: props.thread.environmentId, threadId: props.thread.id };
  return (
    <li data-thread-item={id} data-plugin-row="" data-sidebar-section={props.section} ref={props.sortable?.setNodeRef} className="list-none py-0.5" style={style}>
      <div
        ref={(row) => (row ? props.revealRef?.(row, id) : undefined)}
        role="button" tabIndex={0} data-sidebar-row={id} data-sidebar-parent={props.navigationParent} aria-label={props.thread.title} aria-current={props.isActive ? "page" : undefined}
        className={`cursor-pointer rounded-md relative outline-none focus-visible:ring-1 focus-visible:ring-ring ${props.isActive ? "bg-sidebar-row-active" : "hover:bg-sidebar-row-hover"}`}
        onClick={(event) => { if (!toggled(event)) props.onThreadClick(event, ref); }}
        onDoubleClick={() => props.onStartRename(ref, props.thread.title)}
        onContextMenu={(event) => { event.preventDefault(); props.onContextMenu(ref, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event)); }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "F2") { event.preventDefault(); props.onStartRename(ref, props.thread.title); }
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); props.onThreadActivate(ref); }
        }}
      >
        <Markup html={html} parts={partsOf(props, html)} />
        {/* A plugin that names no place for the title gets the field over its row, in the middle. */}
        {props.isRenaming && !asksFor(html, "title") ? <TitleField props={props} style={{ position: "absolute", insetInline: 8, top: "50%", width: "auto", transform: "translateY(-50%)", height: 24, fontSize: 13 }} /> : null}
      </div>
    </li>
  );
}

export function ListControls(): ReactNode {
  const { controls, error } = useList(), view = useView(), plugin = useListPlugin();
  if (error !== null) return <div role="status" data-plugin-list-error="" title={error} className="flex items-center gap-1.5 px-2 py-1 text-muted-foreground text-xs"><TriangleAlert aria-hidden className="size-3 shrink-0 text-warning" /> Plugin failed, this is T3 Code's own list</div>;
  const settings = plugin?.places.settings;
  if (controls.length === 0 && !settings) return null;
  return (
    <div data-plugin-controls="" className="flex items-center gap-1 px-1 pt-0.5 pb-1">
      {controls.map((control) => (
        <Select key={control.id} items={control.options} value={String(view[control.id] ?? Object.keys(control.options)[0] ?? "")} onValueChange={(value) => { if (typeof value === "string") setView(control.id, value); }}>
          <SelectTrigger size="xs" className="min-w-0 flex-1" aria-label={control.label} title={control.label}><SelectValue /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>{Object.entries(control.options).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectPopup>
        </Select>
      ))}
      {plugin && settings ? <SettingsButton key={plugin.id} plugin={plugin} file={settings} /> : null}
    </div>
  );
}
