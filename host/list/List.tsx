/** Runs the list plugin and draws its rows. */
import { type ComponentProps, type ComponentType, type CSSProperties, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { SidebarThreadRow } from "~/components/sidebar/SidebarThreadRow";
import { contextMenuSourceOf } from "~/contextMenuSource";
import { useProjects } from "~/state/entities";
import type { FromPlugin, ListItem, PluginInfo, ToPlugin } from "../../shared/protocol.ts";
import { address, useHub } from "../hub.ts";
import { listedThreads } from "../threads.ts";
import { readAnswer, threadKey } from "./arrange.ts";
import { Markup } from "./Markup.tsx";
import { flipView, setList, setView, useDepth, useItem, useList, useView, watchThreads } from "./state.ts";

/** One plugin arranges the list: the first by name. */
export function ListPlugin() {
  const { plugins, revision } = useHub();
  const plugin = plugins.find((one) => one.places.list !== undefined);
  // A new key per edit: a version that hung stays off until the plugin changes.
  return plugin ? <Runner key={`${plugin.id}:${revision[plugin.id] ?? 0}`} plugin={plugin} /> : null;
}

const ANSWER_LIMIT_MS = 3000;
function Runner({ plugin }: { plugin: PluginInfo }) {
  const view = useView(), projects = useProjects();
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
      const threads = listedThreads(), value = JSON.stringify({ threads, view: viewNow.current });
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
  const viewNow = useRef(view);
  useEffect(() => { viewNow.current = view; ask.current(); }, [view, projects]);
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
  // T3 Code's own row does the renaming.
  if (item.html !== undefined && !props.isRenaming)
    return <OwnRow {...props} sortable={still} html={item.html} style={{ marginInlineStart: indent, ...(bar ? { boxShadow: bar } : {}) }} />;
  return (
    <>
      <T3 {...props} sortable={still} />
      {item.after !== undefined ? <li role="presentation" className="list-none" style={{ marginInlineStart: indent }} onClick={toggled}><Markup html={item.after} /></li> : null}
      {indent > 0 || bar ? <style>{`li[data-thread-item="${CSS.escape(id)}"]{margin-inline-start:${indent}px;${bar ? `box-shadow:${bar};` : ""}}`}</style> : null}
    </>
  );
}

/** The plugin's drawing in T3 Code's row. Open, select, menu, rename, keyboard and scrolling into view stay T3 Code's. */
function OwnRow({ html, style, ...props }: RowProps & { html: NonNullable<ListItem["html"]>; style: CSSProperties }) {
  const id = threadKey(props.thread), ref = { environmentId: props.thread.environmentId, threadId: props.thread.id };
  return (
    <li data-thread-item={id} data-plugin-row="" data-sidebar-section={props.section} ref={props.sortable?.setNodeRef} className="list-none py-0.5" style={style}>
      <div
        ref={(row) => (row ? props.revealRef?.(row, id) : undefined)}
        role="button" tabIndex={0} data-sidebar-row={id} data-sidebar-parent={props.navigationParent} aria-label={props.thread.title} aria-current={props.isActive ? "page" : undefined}
        className={`cursor-pointer rounded-md outline-none focus-visible:ring-1 focus-visible:ring-ring ${props.isActive ? "bg-sidebar-row-active" : "hover:bg-sidebar-row-hover"}`}
        onClick={(event) => { if (!toggled(event)) props.onThreadClick(event, ref); }}
        onDoubleClick={() => props.onStartRename(ref, props.thread.title)}
        onContextMenu={(event) => { event.preventDefault(); props.onContextMenu(ref, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event)); }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "F2") { event.preventDefault(); props.onStartRename(ref, props.thread.title); }
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); props.onThreadActivate(ref); }
        }}
      >
        <Markup html={html} />
      </div>
    </li>
  );
}

export function ListControls(): ReactNode {
  const { controls, error } = useList(), view = useView();
  if (error !== null) return <div role="status" data-plugin-list-error="" title={error} style={{ fontSize: 12, padding: "4px 8px", color: "var(--muted-foreground)" }}>⚠ Plugin failed, this is T3 Code's own list</div>;
  if (controls.length === 0) return null;
  return (
    <div data-plugin-controls="" style={{ display: "flex", gap: 4, padding: "2px 4px 4px" }}>
      {controls.map((control) => (
        <select
          key={control.id} aria-label={control.label} title={control.label} value={String(view[control.id] ?? Object.keys(control.options)[0] ?? "")} onChange={(event) => setView(control.id, event.target.value)}
          style={{ flex: 1, minWidth: 0, height: 26, fontSize: 12, borderRadius: 6, border: "1px solid var(--border)", background: "transparent", color: "var(--muted-foreground)", padding: "0 4px" }}
        >
          {Object.entries(control.options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      ))}
    </div>
  );
}
