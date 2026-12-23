/** Why a plugin doesn't work, where the reader looks for it, and the words that let their agent repair it. */
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { NAME } from "../shared/brand.ts";
import type { PluginInfo } from "../shared/protocol.ts";
import { projectFolder } from "./hub.ts";
import { useLanguage } from "./language.ts";
import { wordsIn } from "./words.ts";

/** A note of ours in the list, like "@off", is no plugin. */
const isNote = (id: string) => id.startsWith("@");
/** In English, like everything agents get from us. */
const forAgent = ({ id, title, error }: PluginInfo) =>
  `${isNote(id) ? `T3 Code says "${title}"` : `My T3 Code plugin "${title}" (${id}) has a problem`}:\n${error}\n\nRun \`node cli/main.ts status --json\` in ${projectFolder() ?? `the folder of the project ${NAME}`} and do what its "next" says.`;

export function Trouble({ plugin }: { plugin: PluginInfo }) {
  const words = wordsIn(useLanguage()), view = useOwnerWindow(), [copied, setCopied] = useState<string | null>(null);
  if (plugin.error === undefined) return null;
  const text = forAgent(plugin);
  return (
    <div role="alert" data-plugin-trouble={plugin.id} className="flex shrink-0 items-start gap-2 border-border border-b bg-background px-3 py-2 text-foreground text-xs">
      <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{isNote(plugin.id) ? plugin.title : words.trouble}</p>
        <p className="mt-0.5 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-muted-foreground">{plugin.error}</p>
      </div>
      <Button size="xs" variant="outline" onClick={() => void view.navigator.clipboard.writeText(text).then(() => setCopied(text), () => {})}>{copied === text ? words.copied : words.copy}</Button>
    </div>
  );
}
