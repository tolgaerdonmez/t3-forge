/** Somebody else's plugin waits for the user's yes. An agent may bring one; the button to install it is here, where only the user presses. */
import { useState } from "react";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { whyItWaits } from "../shared/manifest.ts";
import type { Ask } from "../shared/protocol.ts";
import { drawerOf, tellHub, useHub } from "./hub.ts";
import { useLanguage } from "./language.ts";
import { wordsIn } from "./words.ts";

const filesOf = ({ id, checksum }: Ask) => `${id} ${checksum}`;
export function Asks() {
  const asks = useHub().plugins.flatMap(({ asks }) => (asks ? [asks] : [])), /** By its files: others that come while it is open are asked about anew. */ [open, setOpen] = useState<string | null>(null);
  if (asks.length === 0) return null;
  return (
    <div role="group" aria-label="Plugins that wait for you" style={{ padding: "4px 8px 0", display: "flex", flexDirection: "column", gap: 4 }}>
      {asks.map((ask) => (
        <Button key={ask.id} variant="outline" size="sm" data-plugin-ask={ask.id} onClick={() => setOpen(filesOf(ask))}>{ask.before ? "Update" : "Install"} “{ask.title}”?</Button>
      ))}
      {asks.map((ask) => <Question key={ask.id} ask={ask} open={open === filesOf(ask)} onClose={() => setOpen(null)} />)}
    </div>
  );
}

/** Said before the yes, or the reader would look for the new one in vain. */
function StandsBack({ ask }: { ask: Ask }) {
  const { plugins } = useHub(), { draws } = wordsIn(useLanguage());
  return (ask.wants ?? []).map((place) => {
    const by = drawerOf(plugins, place), others = plugins.some((plugin) => plugin.id !== ask.id && plugin.places[place] !== undefined);
    if (by?.id === ask.id || (!by && !others)) return null;
    return <p key={place} data-plugin-stands-back={place} style={{ marginTop: 12 }}>{whyItWaits(place, by?.title ?? null)} You can choose this one in the filter button above your threads, under “{draws[place]}”.</p>;
  });
}

function Question({ ask, open, onClose }: { ask: Ask; open: boolean; onClose: () => void }) {
  const [failed, setFailed] = useState(false), answer = async (route: string) => { const heard = await tellHub(route, JSON.stringify({ id: ask.id, checksum: ask.checksum })); setFailed(!heard); if (heard) onClose(); };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <AlertDialogPopup data-plugin-question={ask.id}>
        <AlertDialogHeader>
          <AlertDialogTitle>{ask.before ? "Update" : "Install"} “{ask.title}”?</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            {ask.rights.length === 0 ? <p>It asks for nothing.</p> : (
              <ul style={{ margin: 0, paddingInlineStart: 18, listStyle: "disc", color: "var(--foreground)" }}>
                {ask.rights.map((right) => <li key={right}>{right}{ask.before && !ask.before.rights.includes(right) ? <strong> (new)</strong> : null}</li>)}
              </ul>
            )}
            <p style={{ marginTop: 12 }}>{ask.before ? `Version ${ask.before.version} is installed, this is ${ask.version}` : `Version ${ask.version}`}, from {ask.source}</p>
            <p style={{ marginTop: 12 }}>{ask.warning} Your agent can read its files for you and tell you what it does.</p>
            <StandsBack ask={ask} />
            {failed ? <p role="alert" style={{ marginTop: 12, color: "var(--destructive)" }}>That didn't work. Its files may have changed since; let your agent ask again.</p> : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="ghost" onClick={() => void answer("/decline")}>Don't install</Button>
          <AlertDialogClose render={<Button variant="outline" />}>Later</AlertDialogClose>
          <Button variant={ask.isRisky ? "outline" : "default"} onClick={() => void answer("/install")}>{ask.before ? "Update" : "Install"}</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
