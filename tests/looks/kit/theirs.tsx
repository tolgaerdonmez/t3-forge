// T3 Code's own parts, as its components draw them. Bundled from its checkout by theirs.ts; the names are those of ours.ts.
import { renderToStaticMarkup } from "react-dom/server";
import { ArrowUpIcon, InboxIcon, InfoIcon, PlusIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { PageEmptyState } from "~/components/PageEmptyState";
import { SettingsGroup } from "~/components/settings/SettingsGroup";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Kbd } from "~/components/ui/kbd";
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import { SelectButton } from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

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
  skeleton: <Skeleton style={{ width: 120, height: 12 }} />,
};
console.log(JSON.stringify(Object.fromEntries(Object.entries(parts).map(([name, part]) => { try { return [name, renderToStaticMarkup(part)]; } catch (error) { return [name, `failed: ${error}`]; } }))));
