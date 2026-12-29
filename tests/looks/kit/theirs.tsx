// T3 Code's own parts, as its components draw them. Bundled from its checkout by theirs.ts; the names are those of ours.ts.
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { ArrowUpIcon, CheckIcon, CircleIcon, InboxIcon, InfoIcon, PlusIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { PageEmptyState } from "~/components/PageEmptyState";
import { SettingsGroup } from "~/components/settings/SettingsGroup";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Kbd, KbdGroup } from "~/components/ui/kbd";
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import { SelectButton } from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

/** The classes of a part that stands inside one of T3 Code's larger components. `like`: what is around them in its source, with a group for each piece. */
const written = (file: string, like: RegExp) => {
  const found = like.exec(fs.readFileSync(path.join(process.argv[2]!, "apps/web/src/components", file), "utf8"));
  if (!found) throw new Error(`${file} no longer has it. Look for what stands there now, and change the kit with it`);
  return found.slice(1).join(" ");
};
const RAIL = "pullRequest/guide/GuideRail.tsx", INBOX = "workflows/WorkflowInbox.tsx";
const rail = (active: boolean) => written(RAIL, active ? /"(flex w-full items-start[^"]*)",\s*active\s*\? "([^"]*)"/ : /"(flex w-full items-start[^"]*)",\s*active\s*\? "[^"]*"\s*: "([^"]*)"/);
const choice = (armed: boolean) => written(INBOX, armed ? /"(flex cursor-pointer flex-col[^"]*)",\s*isArmed\s*\? "([^"]*)"/ : /"(flex cursor-pointer flex-col[^"]*)",\s*isArmed\s*\? "[^"]*"\s*: "([^"]*)"/);
const Row = ({ active = false, seen = false }) => <button className={rail(active)}>{seen ? <CheckIcon className="my-0.5 size-4 shrink-0 text-muted-foreground" /> : <CircleIcon className="my-0.5 size-4 shrink-0 text-muted-foreground" />}<span className="flex min-w-0 flex-col gap-0.5"><span className="text-sm text-foreground">A question</span><span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span>January 5</span></span></span></button>;
const Choice = ({ armed = false }) => <button className={choice(armed)}><span className="flex w-full items-center gap-2 text-sm font-medium"><Kbd variant="outline">1</Kbd><span className="min-w-0 flex-1 truncate">Blue</span></span><span className="line-clamp-2 text-xs text-muted-foreground">Calm</span></button>;

const parts = {
  button: <Button variant="outline">Save as</Button>,
  "button small": <Button variant="outline" size="sm">Save as</Button>,
  "button tiny": <Button variant="outline" size="xs">Save as</Button>,
  "button, icon": <Button variant="outline" size="sm"><PlusIcon />Add</Button>,
  "button, disabled": <Button variant="outline" disabled>Save as</Button>,
  primary: <Button>Send</Button>,
  "primary small": <Button size="sm">Send</Button>,
  "primary, disabled": <Button disabled>Send</Button>,
  ghost: <Button variant="ghost-muted" size="xs">Postpone</Button>,
  danger: <Button variant="destructive-outline" size="sm">Delete</Button>,
  "square small": <Button variant="ghost-muted" size="icon-sm"><XIcon /></Button>,
  "square tiny": <Button variant="ghost-muted" size="icon-xs"><XIcon /></Button>,
  "square primary": <Button size="icon"><ArrowUpIcon /></Button>,
  input: <Input nativeInput placeholder="A note" />,
  "input small": <Input nativeInput size="sm" placeholder="A note" />,
  textarea: <Textarea placeholder="A note" />,
  select: <SelectButton>By name</SelectButton>,
  "select tiny": <SelectButton size="xs">By name</SelectButton>,
  checkbox: <Checkbox />, "checkbox on": <Checkbox defaultChecked />,
  radio: <RadioGroup><Radio value="a" /></RadioGroup>, "radio on": <RadioGroup defaultValue="a"><Radio value="a" /></RadioGroup>,
  switch: <Switch />, "switch on": <Switch defaultChecked />,
  segmented: <ToggleGroup defaultValue={["a"]}><ToggleGroupItem value="a">All</ToggleGroupItem><ToggleGroupItem value="b">Mine</ToggleGroupItem></ToggleGroup>,
  badge: <Badge variant="secondary">Recommended</Badge>, "badge info": <Badge variant="info">New</Badge>, "badge success": <Badge variant="success">Done</Badge>, "badge warning": <Badge variant="warning">Waits</Badge>, "badge error": <Badge variant="error">Failed</Badge>,
  card: <SettingsGroup><div style={{ padding: 12, fontSize: 14, lineHeight: "20px" }}>One thing</div></SettingsGroup>,
  empty: <div style={{ padding: "32px 24px" }}><PageEmptyState icon={<InboxIcon />} title="Nothing waits" description="What comes next stands here." /></div>,
  notice: <Alert size="compact"><InfoIcon /><AlertDescription>Something to know</AlertDescription></Alert>,
  "notice warning": <Alert size="compact" variant="warning"><TriangleAlertIcon /><AlertDescription>Look at this</AlertDescription></Alert>,
  "notice error": <Alert size="compact" variant="error"><TriangleAlertIcon /><AlertDescription>It failed</AlertDescription></Alert>,
  "row, two lines": <Row />, "row, two lines, chosen": <Row active />, "row, two lines, another icon": <Row seen />,
  rows: <ul className={written("ui/sidebar.tsx", /"(flex w-full min-w-0 flex-col gap-1)"[^)]*\)\}\s*data-sidebar="menu"/)}><li><Row active /></li><li><Row /></li></ul>,
  choice: <Choice />, "choice, chosen": <Choice armed />,
  progress: <div className={written("settings/VoiceSettingsPanel.tsx", /className="(h-1 overflow-hidden rounded-full[^"]*)"/)} style={{ width: 200 }}><div className={written("settings/VoiceSettingsPanel.tsx", /className="(h-full bg-primary[^"]*)"/)} style={{ width: "40%" }} /></div>,
  keys: <div className={written("ui/command.tsx", /"(relative flex items-center justify-between gap-2 rounded-b-[^"]*)"/)}><div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5"><KbdGroup><Kbd>Esc</Kbd><span>Close</span></KbdGroup><KbdGroup><Kbd>↵</Kbd><span>Send</span></KbdGroup></div></div>,
  tooltip: <div className={written("ui/tooltip.tsx", /"(relative flex origin-[^"]*)",[\s\S]*?: "(border bg-popover[^"]*)",[\s\S]*?: "(max-w-80[^"]*)"/)}><div className={written("ui/tooltip.tsx", /className=\{cn\(\s*"([^"]*)",\s*!props\.dir && variant !== "code" && "([^"]*)",\s*\)\}\s*data-slot="tooltip-viewport"/)}>Look again</div></div>,
  skeleton: <Skeleton style={{ width: 120, height: 12 }} />,
};
console.log(JSON.stringify(Object.fromEntries(Object.entries(parts).map(([name, part]) => { try { return [name, renderToStaticMarkup(part)]; } catch (error) { return [name, `<p>failed: ${error}</p>`]; } }))));
