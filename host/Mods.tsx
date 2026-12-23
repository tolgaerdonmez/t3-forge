/** Every mod there is, on or off: a section of T3 Code's own settings. And the question that comes when two can't be on together. */
import { Blocks } from "lucide-react";
import { Children, type ComponentProps, type ComponentType, createContext, isValidElement, type MouseEvent, type ReactNode, use, useRef, useState } from "react";
import { AppRouteModalClose } from "~/components/AppRouteModal";
import type { SettingsSidebarNav } from "~/components/settings/SettingsSidebarNav";
import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { Switch } from "~/components/ui/switch";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem, WorkspaceBreadcrumbSeparator } from "~/components/WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "~/components/WorkspacePageContainer";
import { NAME } from "../shared/brand.ts";
import { SHARED, type SharedPlace } from "../shared/manifest.ts";
import { type Ask, type ForgeNews, type ModInfo, shortSource } from "../shared/protocol.ts";
import { hasDraft } from "./Frame.tsx";
import { projectFolder, tellHub, useHub } from "./hub.ts";
import { ModIcon } from "./Icon.tsx";
import { useLanguage } from "./language.ts";
import { Against, Question } from "./Question.tsx";
import { wordsIn } from "./words.ts";

const turn = ({ key }: ModInfo, on: boolean, more: { instead?: boolean; draws?: readonly SharedPlace[] } = {}) => tellHub("/switch", JSON.stringify({ key, on, ...more }));
export const useAll = () => useHub().mods.filter(({ key }) => key !== undefined);

export const InSettings = createContext<{ readonly isOpen: boolean; readonly open: () => void } | null>(null);
/** The first group of T3 Code's sections. */
export function isPreferences(children: ReactNode) { let has = false; Children.forEach(children, (one) => { if (isValidElement(one) && one.key === "/settings/keybindings") has = true; }); return has; }
export function SettingsItem() {
  const settings = use(InSettings), label = wordsIn(useLanguage()).all, isActive = settings?.isOpen === true;
  if (useAll().length === 0) return null;
  // T3 Code's keys lead through everything with a section's mark. On a narrow screen only the icon is there.
  return <SidebarMenuItem><SidebarMenuButton data-settings-section="mods" data-mods-entry="" aria-current={isActive ? "page" : undefined} isActive={isActive} onClick={settings?.open}><Blocks /><span className="truncate max-md:sr-only">{label}</span></SidebarMenuButton></SidebarMenuItem>;
}
type NavProps = ComponentProps<typeof SettingsSidebarNav>;
/** T3 Code's list of sections, and beside it ours while it is chosen. It has no address: T3 Code's own page wouldn't know it. */
export function SettingsNav({ T3, props }: { T3: ComponentType<NavProps>; props: NavProps }) {
  /** The section it was opened from. Going to another one leaves ours. */
  const [from, setFrom] = useState<string | null>(null), isOpen = useAll().length > 0 && from === props.pathname;
  const leave = ({ target }: MouseEvent) => { if (target instanceof Element && target.closest("[data-settings-section]:not([data-mods-entry]), [role=option]")) setFrom(null); };
  return (
    <InSettings value={{ isOpen, open: () => setFrom(props.pathname) }}>
      <div className="contents" onClickCapture={leave}><T3 {...props} pathname={isOpen ? "" : props.pathname} /></div>
      {isOpen ? <><style>{"[data-mods-page] + div { display: none; }"}</style><AllMods /></> : null}
    </InSettings>
  );
}

const agree = ({ id, checksum }: Ask) => tellHub("/install", JSON.stringify({ id, checksum }));

/** This project itself: the version in use, and what is new. Bringing that runs new code of ours, so it is a command for whoever set this up, not a button. */
function Forge({ version, news }: { version: string; news: ForgeNews | null }) {
  const words = wordsIn(useLanguage()), view = useOwnerWindow(), [isCopied, setIsCopied] = useState(false);
  const forAgent = news && `${NAME} ${news.version} is out, made for T3 Code ${news.t3}. Run \`node cli/main.ts upgrade ${news.version}\` in ${projectFolder() ?? `the folder of the project ${NAME}`}. If it doesn't work here, everything stays as it was.`;
  return (
    <SettingsSection title={NAME}>
      <SettingsRow data-mods-forge={version} title={words.version(version)} description={news?.failed ? words.wentBack(news.version, version) : words.inUse} />
      {news && !news.failed ? (
        <SettingsRow
          data-mods-news={news.version} title={words.isOut(`${NAME} ${news.version}`)} description={words.madeFor(news.t3.replace(/^v/, ""))}
          status={<span className="block max-h-40 overflow-y-auto whitespace-pre-wrap">{news.changes.replace(/^## \S+\n+(For T3 Code .*\n+)?/, "").replace(/^## /gm, "")}</span>}
          control={<Button size="sm" variant="outline" onClick={() => void view.navigator.clipboard.writeText(forAgent!).then(() => setIsCopied(true), () => {})}>{isCopied ? words.copied : words.copy}</Button>}
        />
      ) : null}
    </SettingsSection>
  );
}

function AllMods() {
  const words = wordsIn(useLanguage()), all = useAll().toSorted((a, b) => a.title.localeCompare(b.title)), [asked, setAsked] = useState<string | null>(null), [isLost, setIsLost] = useState(false);
  const { mods } = useHub(), forge = mods.find((one) => one.forge)?.forge, updates = new Map(mods.flatMap(({ asks, clashes = [] }) => (asks?.before ? [[asks.id, { ask: asks, clashes }]] : []))), [updating, setUpdating] = useState<string | null>(null);
  /** The same rights as before, from the same place: one press may stand for all of them. */
  const alike = [...updates.values()].filter(({ ask, clashes }) => clashes.length === 0 && !ask.isElsewhere && !ask.isRisky && ask.rights.every((right) => ask.before!.rights.includes(right)));
  const updateAll = async () => { let heard = true; for (const { ask } of alike) heard = (await agree(ask)) && heard; return heard; };
  const page = useRef<HTMLDivElement>(null);
  const tell = (sent: Promise<boolean>) => void sent.then((heard) => setIsLost(!heard));
  const section = (title: string, mods: readonly ModInfo[], action?: ReactNode) => mods.length === 0 ? null : (
    <SettingsSection title={title} headerAction={action}>
      {mods.map((mod) => (
        <SettingsRow
          key={mod.key} data-mod-switch={mod.key}
          title={<span className="inline-flex items-center gap-2"><ModIcon mod={mod} />{mod.title}</span>}
          description={[words.version(mod.version), mod.source && shortSource(mod.source)].filter(Boolean).join(" · ")}
          status={told(mod)}
          control={<Switch aria-label={mod.title} checked={mod.off === undefined} onCheckedChange={(on) => { if (on && mod.clashes?.length) setAsked(mod.id); else tell(turn(mod, on)); }} />}
        />
      ))}
    </SettingsSection>
  );
  /** What is to say about one, each on its own line. A newer one is also the way out of a mistake, so it comes right after it. */
  function told(mod: ModInfo) {
    const id = mod.off?.id ?? mod.id, found = mod.source === undefined ? undefined : updates.get(id), { blocked, behind, off } = mod;
    const lines = [
      mod.error,
      found && <>{words.newer(found.ask.version)} {off ? `${words.staysOff} ` : null}<Button size="xs" variant="outline" className="ms-1" data-mod-update={id} onClick={() => setUpdating(id)}>{words.look}</Button></>,
      blocked && (blocked.needs === undefined ? words.refused(blocked.version, blocked.why) : words.needs(blocked.version, `${NAME} ${blocked.needs}`, blocked.isOut ?? "unknown")),
      ...(mod.error || !behind ? [] : SHARED.map((place) => { const other = behind[place]; return other !== undefined && <>{words.behind[place](other)} <Button size="xs" variant="outline" className="ms-1" onClick={() => tell(turn(mod, true, { draws: [place] }))}>{words.takeOver}</Button></>; })),
      off && [...(mod.clashes ?? []).map(({ over, title: other }) => words.over[over](other)), hasDraft(off.id) ? words.written : ""].filter(Boolean).join(" "),
    ].filter(Boolean);
    return lines.length === 0 ? undefined : lines.map((line, at) => <span key={at} className="block">{line}</span>);
  }
  const isInstalled = ({ source }: ModInfo) => source !== undefined;
  return (
    <div ref={page} tabIndex={-1} data-mods-page="" className="outline-none flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b ps-5 pe-2"><WorkspaceBreadcrumb ariaLabel={`${words.settings}: ${words.all}`}><WorkspaceBreadcrumbItem>{words.settings}</WorkspaceBreadcrumbItem><WorkspaceBreadcrumbSeparator /><WorkspaceBreadcrumbItem current className="truncate">{words.all}</WorkspaceBreadcrumbItem></WorkspaceBreadcrumb><div className="ms-auto"><AppRouteModalClose /></div></header>
      <div className="topbar-scroll-fade min-h-0 flex-1 overflow-y-auto">
      <WorkspacePageContainer width="readable" className="gap-8">
        {isLost ? <p role="alert" className="px-4 text-destructive-foreground text-sm">{words.lost}</p> : null}
        {forge ? <Forge {...forge} /> : null}
        {section(words.yours, all.filter((one) => !isInstalled(one)))}
        {section(words.installed, all.filter(isInstalled), alike.length > 1 ? <Button size="xs" variant="outline" data-mods-update-all="" onClick={() => { page.current?.focus(); tell(updateAll()); }}>{words.updateAll(alike.length)}</Button> : undefined)}
      </WorkspacePageContainer>
      </div>
      {[...updates.values()].map(({ ask, clashes }) => <Question key={`${ask.id} ${ask.checksum}`} ask={ask} clashes={clashes} open={updating === ask.id} onClose={() => setUpdating(null)} after={page} />)}
      {all.map((mod) => <Instead key={mod.key} mod={mod} open={asked === mod.id} onClose={() => setAsked(null)} />)}
    </div>
  );
}

/** `mayLeave`: nobody pressed its switch, so it can also be left as it is for good. */
function Instead({ mod, open, mayLeave = false, onClose }: { mod: ModInfo; open: boolean; mayLeave?: boolean; onClose: () => void }) {
  const language = useLanguage(), words = wordsIn(language), [isLost, setIsLost] = useState(false), clashes = mod.clashes ?? [];
  const answer = async (on: boolean) => { const heard = await turn(mod, on, { instead: on }); setIsLost(!heard); if (heard) onClose(); };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <AlertDialogPopup data-mod-instead={mod.key} finalFocus={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{words.instead(mod.title, clashes.map(({ title }) => title))}</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            {clashes.length === 0 ? words.wasOff : <Against clashes={clashes} language={language} />}
            {isLost ? <span role="alert" className="mt-3 block text-destructive-foreground">{words.lost}</span> : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {mayLeave ? <Button variant="ghost" onClick={() => void answer(false)}>{words.leaveOff}</Button> : null}
          <AlertDialogClose render={<Button variant="outline" />}>{mayLeave ? words.later : words.cancel}</AlertDialogClose>
          <Button onClick={() => void answer(true)}>{words.use(mod.title)}</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
/** One that came or was edited and couldn't be on beside another one waits here, like one that wants to be installed. */
export function Undecided() {
  const words = wordsIn(useLanguage()), asking = useAll().filter(({ off }) => off?.asks), [open, setOpen] = useState<string | null>(null);
  return asking.map((mod) => (
    <div key={mod.key} className="contents">
      <Button variant="outline" size="sm" data-mod-undecided={mod.key} onClick={() => setOpen(mod.id)}>{words.instead(mod.title, [])}</Button>
      <Instead mod={mod} open={open === mod.id} mayLeave onClose={() => setOpen(null)} />
    </div>
  ));
}
