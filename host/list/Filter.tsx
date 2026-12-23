/** A list plugin's menus in T3 Code's own filter button, between its projects and its computers. */
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, SlidersHorizontalIcon } from "lucide-react";
import { type ComponentProps, type ComponentType, createContext, type KeyboardEvent, use, useId, useState } from "react";
import type { SidebarProjectScopeMenu } from "~/components/sidebar/SidebarProjectScopeMenu";
import type { VirtualizedComboboxList } from "~/components/VirtualizedComboboxList";
import type { ListControl } from "../../shared/protocol.ts";
import { useListPlugin } from "../hub.ts";
import { useLanguage } from "../language.ts";
import { wordsIn } from "../words.ts";
import { openSettings, setView, useList, useView } from "./state.ts";

/** The same list of T3 Code stands in other menus, too. Set only inside the filter's: what closes it. */
const InFilter = createContext<(() => void) | null>(null);
const startOf = (control: ListControl) => Object.keys(control.options)[0] ?? "";

export function FilterButton({ T3, props }: { T3: ComponentType<ComponentProps<typeof SidebarProjectScopeMenu>>; props: ComponentProps<typeof SidebarProjectScopeMenu> }) {
  const { controls } = useList(), view = useView(), plugin = useListPlugin(), [round, setRound] = useState(0);
  // Also while the plugin has nothing to say, or an open menu would close with every edit of it.
  if (!plugin) return <T3 {...props} />;
  const active = controls.filter((control) => control.marks !== false && view[control.id] !== undefined && view[control.id] !== startOf(control) && control.options[String(view[control.id])] !== undefined);
  return (
    <span data-plugin-filter="" className="relative inline-flex shrink-0">
      {/* A new key closes it: the menu keeps for itself whether it is open. */}
      <InFilter value={() => setRound(round + 1)}><T3 key={round} {...props} /></InFilter>
      {active.length > 0 ? (
        <>
          {/* As T3 Code marks a choice of computers. */}
          <span data-plugin-filter-mark="" aria-hidden className="pointer-events-none absolute top-1 right-1 size-1.5 rounded-full bg-warning ring-2 ring-sidebar" />
          <span role="status" className="sr-only">{active.map((control) => `${control.label}: ${control.options[String(view[control.id])]}`).join(" · ")}</span>
        </>
      ) : null}
    </span>
  );
}

type List = ComponentProps<typeof VirtualizedComboboxList>;
export function FilterList({ T3, props }: { T3: ComponentType<List>; props: List }) {
  const close = use(InFilter);
  return <><T3 {...props} />{close ? <Group close={close} /> : null}</>;
}

const ROW = "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left text-base outline-none hover:bg-accent sm:min-h-7 sm:text-sm";
const RING = "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
/** The keys belong to what is chosen here. T3 Code's menu would go through its projects with them. */
const keep = (event: KeyboardEvent) => { if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation(); };

function Group({ close }: { close: () => void }) {
  const { controls } = useList(), plugin = useListPlugin(), [open, setOpen] = useState<string | null>(null), words = wordsIn(useLanguage());
  if (!plugin || (controls.length === 0 && !plugin.places.settings)) return null;
  return (
    <div data-plugin-controls="" role="group" aria-label={plugin.title} onKeyDown={keep} className="shrink-0 border-t border-border/70 p-1">
      {controls.map((control) => <Control key={control.id} control={control} isOpen={open === control.id} onToggle={() => setOpen(open === control.id ? null : control.id)} />)}
      {plugin.places.settings ? (
        <button type="button" data-plugin-settings-button="" className={`${ROW} ${RING}`} onClick={() => { close(); openSettings({ thread: null }); }}>
          <SlidersHorizontalIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />{words.customize}
        </button>
      ) : null}
    </div>
  );
}
/** One line that says what is chosen, and unfolds like T3 Code's choice of computers. */
function Control({ control, isOpen, onToggle }: { control: ListControl; isOpen: boolean; onToggle: () => void }) {
  const view = useView(), panel = useId(), given = String(view[control.id] ?? ""), chosen = control.options[given] === undefined ? startOf(control) : given, Chevron = isOpen ? ChevronUpIcon : ChevronDownIcon;
  return (
    <>
      <button type="button" aria-expanded={isOpen} aria-controls={panel} aria-label={`${control.label}: ${control.options[chosen] ?? ""}`} className={`${ROW} ${RING}`} onClick={onToggle}>
        <span className="shrink-0">{control.label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-muted-foreground">{control.options[chosen]}</span>
        <Chevron aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {isOpen ? (
        <div id={panel} role="radiogroup" aria-label={control.label}>
          {Object.entries(control.options).map(([value, label]) => (
            <label key={value} className={`${ROW} ps-5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring`}>
              <input type="radio" name={panel} className="sr-only" checked={value === chosen} onChange={() => setView(control.id, value)} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {value === chosen ? <CheckIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
            </label>
          ))}
        </div>
      ) : null}
    </>
  );
}
