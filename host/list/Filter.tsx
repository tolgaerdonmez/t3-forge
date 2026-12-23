/** A list plugin's menus in T3 Code's own filter button, between its projects and its computers; and who draws, where only one plugin can. */
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, SlidersHorizontalIcon } from "lucide-react";
import { type ComponentProps, type ComponentType, createContext, type KeyboardEvent, use, useId, useState } from "react";
import type { SidebarProjectScopeMenu } from "~/components/sidebar/SidebarProjectScopeMenu";
import type { VirtualizedComboboxList } from "~/components/VirtualizedComboboxList";
import { type Script, SCRIPTS } from "../../shared/manifest.ts";
import type { ListControl, PluginInfo } from "../../shared/protocol.ts";
import { drawerOf, tellHub, useHub, useListPlugin } from "../hub.ts";
import { useLanguage } from "../language.ts";
import { wordsIn } from "../words.ts";
import { openSettings, setView, useList, useView } from "./state.ts";

/** The same list of T3 Code stands in other menus, too. Set only inside the filter's: what closes it. */
const InFilter = createContext<(() => void) | null>(null);
const startOf = (control: ListControl) => Object.keys(control.options)[0] ?? "";

export function FilterButton({ T3, props }: { T3: ComponentType<ComponentProps<typeof SidebarProjectScopeMenu>>; props: ComponentProps<typeof SidebarProjectScopeMenu> }) {
  const { controls } = useList(), view = useView(), plugin = useListPlugin(), hasChoice = useChoices().length > 0, [round, setRound] = useState(0);
  // Also while the plugin has nothing to say, or an open menu would close with every edit of it.
  if (!plugin && !hasChoice) return <T3 {...props} />;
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
  return <><T3 {...props} />{close ? <><Group close={close} /><Drawers /></> : null}</>;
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
function Control({ control, isOpen, onToggle }: { control: ListControl; isOpen: boolean; onToggle: () => void }) {
  const given = String(useView()[control.id] ?? ""), chosen = control.options[given] === undefined ? startOf(control) : given;
  return <Line label={control.label} options={Object.entries(control.options)} chosen={chosen} isOpen={isOpen} onToggle={onToggle} onChoose={(value) => setView(control.id, value)} />;
}
/** One line that says what is chosen, and unfolds like T3 Code's choice of computers. */
function Line({ label, options, chosen, isOpen, onToggle, onChoose }: { label: string; options: readonly (readonly [value: string, label: string])[]; chosen: string; isOpen: boolean; onToggle: () => void; onChoose: (value: string) => void }) {
  const panel = useId(), now = options.find(([value]) => value === chosen)?.[1] ?? "", Chevron = isOpen ? ChevronUpIcon : ChevronDownIcon;
  return (
    <>
      <button type="button" aria-expanded={isOpen} aria-controls={panel} aria-label={`${label}: ${now}`} className={`${ROW} ${RING}`} onClick={onToggle}>
        <span className="shrink-0">{label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-muted-foreground">{now}</span>
        <Chevron aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {isOpen ? (
        <div id={panel} role="radiogroup" aria-label={label}>
          {options.map(([value, name]) => (
            <label key={value} className={`${ROW} ps-5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring`}>
              <input type="radio" name={panel} className="sr-only" checked={value === chosen} onChange={() => onChoose(value)} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {value === chosen ? <CheckIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
            </label>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** Places with something to choose: two plugins would like to have one, or a single one stands back. */
function useChoices(): { readonly place: Script; readonly could: readonly PluginInfo[]; readonly by: PluginInfo | undefined }[] {
  const { plugins } = useHub();
  return SCRIPTS.map((place) => ({ place, could: plugins.filter((plugin) => plugin.places[place] !== undefined), by: drawerOf(plugins, place) })).filter(({ could, by }) => could.length > 1 || (could.length === 1 && !by));
}
function Drawers() {
  const choices = useChoices(), [open, setOpen] = useState<string | null>(null), [isLost, setIsLost] = useState(false), words = wordsIn(useLanguage());
  if (choices.length === 0) return null;
  return (
    <div data-plugin-drawers="" role="group" aria-label="Plugins" onKeyDown={keep} className="shrink-0 border-t border-border/70 p-1">
      {choices.map(({ place, could, by }) => {
        // A plugin can call itself anything, also what another one or T3 Code is called.
        const names = [words.nobody[place], ...could.map(({ title }) => title)], isTaken = (title: string) => names.filter((name) => name === title).length > 1;
        return (
          <Line
            key={place} label={words.draws[place]} chosen={by?.id ?? ""} isOpen={open === place} onToggle={() => setOpen(open === place ? null : place)}
            options={[["", words.nobody[place]], ...could.map(({ id, title }) => [id, isTaken(title) ? `${title} (${id})` : title] as const)]}
            onChoose={(id) => void tellHub("/draws", JSON.stringify({ place, by: id === "" ? null : id })).then((heard) => setIsLost(!heard))}
          />
        );
      })}
      {isLost ? <p role="alert" className="px-2 py-1 text-destructive-foreground text-xs">{words.lost}</p> : null}
    </div>
  );
}
