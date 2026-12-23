/** Every plugin there is, on or off: a section of T3 Code's own settings. And the question that comes when two can't be on together. */
import { Blocks } from "lucide-react";
import { Children, type ComponentProps, type ComponentType, createContext, isValidElement, type MouseEvent, type ReactNode, use, useState } from "react";
import { AppRouteModalClose } from "~/components/AppRouteModal";
import type { SettingsSidebarNav } from "~/components/settings/SettingsSidebarNav";
import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { Switch } from "~/components/ui/switch";
import { WorkspacePageContainer } from "~/components/WorkspacePageContainer";
import type { Clash, PluginInfo } from "../shared/protocol.ts";
import { hasDraft } from "./Frame.tsx";
import { tellHub, useHub } from "./hub.ts";
import { PluginIcon } from "./Icon.tsx";
import { useLanguage } from "./language.ts";
import { wordsIn } from "./words.ts";

const turn = ({ key }: PluginInfo, on: boolean, more: { instead?: boolean; beside?: boolean } = {}) => tellHub("/switch", JSON.stringify({ key, on, ...more }));
export const useAll = () => useHub().plugins.filter(({ key }) => key !== undefined);

export const InSettings = createContext<{ readonly isOpen: boolean; readonly open: () => void } | null>(null);
/** The first group of T3 Code's sections. */
export function isPreferences(children: ReactNode) { let has = false; Children.forEach(children, (one) => { if (isValidElement(one) && one.key === "/settings/keybindings") has = true; }); return has; }
export function SettingsItem() {
  const settings = use(InSettings), label = wordsIn(useLanguage()).all, isActive = settings?.isOpen === true;
  if (useAll().length === 0) return null;
  // T3 Code's keys lead through everything with a section's mark. On a narrow screen only the icon is there.
  return <SidebarMenuItem><SidebarMenuButton data-settings-section="plugins" data-plugins-entry="" aria-current={isActive ? "page" : undefined} isActive={isActive} onClick={settings?.open}><Blocks /><span className="truncate max-md:sr-only">{label}</span></SidebarMenuButton></SidebarMenuItem>;
}
type NavProps = ComponentProps<typeof SettingsSidebarNav>;
/** T3 Code's list of sections, and beside it ours while it is chosen. It has no address: T3 Code's own page wouldn't know it. */
export function SettingsNav({ T3, props }: { T3: ComponentType<NavProps>; props: NavProps }) {
  /** The section it was opened from. Going to another one leaves ours. */
  const [from, setFrom] = useState<string | null>(null), isOpen = useAll().length > 0 && from === props.pathname;
  const leave = ({ target }: MouseEvent) => { if (target instanceof Element && target.closest("[data-settings-section]:not([data-plugins-entry]), [role=option]")) setFrom(null); };
  return (
    <InSettings value={{ isOpen, open: () => setFrom(props.pathname) }}>
      <div className="contents" onClickCapture={leave}><T3 {...props} pathname={isOpen ? "" : props.pathname} /></div>
      {isOpen ? <><style>{"[data-plugins-page] + div { display: none; }"}</style><AllPlugins /></> : null}
    </InSettings>
  );
}

function AllPlugins() {
  const words = wordsIn(useLanguage()), all = useAll().toSorted((a, b) => a.title.localeCompare(b.title)), [asked, setAsked] = useState<string | null>(null), [isLost, setIsLost] = useState(false);
  const tell = (sent: Promise<boolean>) => void sent.then((heard) => setIsLost(!heard));
  const section = (title: string, plugins: readonly PluginInfo[]) => plugins.length === 0 ? null : (
    <SettingsSection title={title}>
      {plugins.map((plugin) => (
        <SettingsRow
          key={plugin.key} data-plugin-switch={plugin.key}
          title={<span className="inline-flex items-center gap-2"><PluginIcon plugin={plugin} />{plugin.title}</span>}
          description={[words.version(plugin.version), plugin.source].filter(Boolean).join(" · ")}
          status={plugin.error ?? (plugin.behind !== undefined
            ? <>{words.behind(plugin.behind)} <Button size="xs" variant="outline" className="ms-1" onClick={() => tell(turn(plugin, true, { beside: true }))}>{words.takeOver}</Button></>
            : plugin.off ? [...(plugin.clashes ?? []).map(({ over, title: other }) => words.over[over](other)), hasDraft(plugin.off.id) ? words.written : ""].filter(Boolean).join(" ") : undefined)}
          control={<Switch aria-label={plugin.title} checked={plugin.off === undefined} onCheckedChange={(on) => { if (on && plugin.clashes?.length) setAsked(plugin.id); else tell(turn(plugin, on)); }} />}
        />
      ))}
    </SettingsSection>
  );
  const isInstalled = ({ source }: PluginInfo) => source !== undefined;
  return (
    <div data-plugins-page="" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b ps-5 pe-2"><h1 className="font-medium text-sm">{words.all}</h1><div className="ms-auto"><AppRouteModalClose /></div></header>
      <div className="topbar-scroll-fade min-h-0 flex-1 overflow-y-auto">
      <WorkspacePageContainer width="readable" className="gap-8">
        {isLost ? <p role="alert" className="px-4 text-destructive-foreground text-sm">{words.lost}</p> : null}
        {section(words.yours, all.filter((one) => !isInstalled(one)))}
        {section(words.installed, all.filter(isInstalled))}
      </WorkspacePageContainer>
      </div>
      {all.map((plugin) => <Instead key={plugin.key} plugin={plugin} open={asked === plugin.id} onClose={() => setAsked(null)} />)}
    </div>
  );
}

/** What stands against it, and what goes when it comes. */
export function Against({ clashes, language }: { clashes: readonly Clash[]; language: string }) {
  const words = wordsIn(language);
  return clashes.map(({ key, title, over, places }) => <span key={key} data-plugin-against={key} className="mt-3 block">{words.over[over](title)} {words.goes(title, places)} {hasDraft(key.split("/").at(-1)!) ? words.written : null}</span>);
}

/** `mayLeave`: nobody pressed its switch, so it can also be left as it is for good. */
function Instead({ plugin, open, mayLeave = false, onClose }: { plugin: PluginInfo; open: boolean; mayLeave?: boolean; onClose: () => void }) {
  const language = useLanguage(), words = wordsIn(language), [isLost, setIsLost] = useState(false), clashes = plugin.clashes ?? [];
  const answer = async (on: boolean) => { const heard = await turn(plugin, on, { instead: on }); setIsLost(!heard); if (heard) onClose(); };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <AlertDialogPopup data-plugin-instead={plugin.key} finalFocus={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{words.instead(plugin.title, clashes.map(({ title }) => title))}</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            {clashes.length === 0 ? words.wasOff : <Against clashes={clashes} language={language} />}
            {isLost ? <span role="alert" className="mt-3 block text-destructive-foreground">{words.lost}</span> : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {mayLeave ? <Button variant="ghost" onClick={() => void answer(false)}>{words.leaveOff}</Button> : null}
          <AlertDialogClose render={<Button variant="outline" />}>{mayLeave ? words.later : words.cancel}</AlertDialogClose>
          <Button onClick={() => void answer(true)}>{words.use(plugin.title)}</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
/** One that came or was edited and couldn't be on beside another one waits here, like one that wants to be installed. */
export function Undecided() {
  const words = wordsIn(useLanguage()), asking = useAll().filter(({ off }) => off?.asks), [open, setOpen] = useState<string | null>(null);
  return asking.map((plugin) => (
    <div key={plugin.key} className="contents">
      <Button variant="outline" size="sm" data-plugin-undecided={plugin.key} onClick={() => setOpen(plugin.id)}>{words.instead(plugin.title, [])}</Button>
      <Instead plugin={plugin} open={open === plugin.id} mayLeave onClose={() => setOpen(null)} />
    </div>
  ));
}
