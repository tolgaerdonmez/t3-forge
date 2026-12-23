/** Somebody else's mod waits for the user's yes. An agent may bring one; the button to install it is here, where only the user presses. */
import { useState } from "react";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import type { Ask, Clash } from "../shared/protocol.ts";
import { tellHub, useHub } from "./hub.ts";
import { Against, Undecided, useAll } from "./Mods.tsx";

const filesOf = ({ id, checksum }: Ask) => `${id} ${checksum}`;
export function Asks() {
  const asks = useHub().mods.flatMap(({ asks, clashes = [] }) => (asks ? [{ ask: asks, clashes }] : [])), isUndecided = useAll().some(({ off }) => off?.asks), /** By its files: others that come while it is open are asked about anew. */ [open, setOpen] = useState<string | null>(null);
  if (asks.length === 0 && !isUndecided) return null;
  return (
    <div role="group" aria-label="Mods that wait for you" style={{ padding: "4px 8px 0", display: "flex", flexDirection: "column", gap: 4 }}>
      {asks.map(({ ask }) => (
        <Button key={ask.id} variant="outline" size="sm" data-mod-ask={ask.id} onClick={() => setOpen(filesOf(ask))}>{ask.before ? "Update" : "Install"} “{ask.title}”?</Button>
      ))}
      {asks.map(({ ask, clashes }) => <Question key={ask.id} ask={ask} clashes={clashes} open={open === filesOf(ask)} onClose={() => setOpen(null)} />)}
      <Undecided />
    </div>
  );
}

function Question({ ask, clashes, open, onClose }: { ask: Ask; clashes: readonly Clash[]; open: boolean; onClose: () => void }) {
  const [failed, setFailed] = useState(false), [instead, setInstead] = useState(false), answer = async (route: string) => { const heard = await tellHub(route, JSON.stringify({ id: ask.id, checksum: ask.checksum, instead })); setFailed(!heard); if (heard) onClose(); };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <AlertDialogPopup data-mod-question={ask.id}>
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
            {clashes.length > 0 ? (
              <>
                <p><Against clashes={clashes} language="en" isChosen={instead} />{instead ? null : <> Without your tick “{ask.title}” stays switched off, until you choose it in Settings → Mods.</>}</p>
                <Label className="mt-3 text-foreground"><Checkbox checked={instead} onCheckedChange={(on) => setInstead(on === true)} />Use it instead of {clashes.map(({ title }) => `“${title}”`).join(" and ")}</Label>
              </>
            ) : null}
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
