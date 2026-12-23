/** The question before a mod is installed or updated. */
import { type RefObject, useRef, useState } from "react";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import { type Ask, type Clash, shortSource } from "../shared/protocol.ts";
import { hasDraft } from "./Frame.tsx";
import { tellHub } from "./hub.ts";
import { wordsIn } from "./words.ts";

const FILES = 8;
/** What stands against it, and what goes when it comes. */
export function Against({ clashes, language, isChosen = true }: { clashes: readonly Clash[]; language: string; /** It comes, so they go. */ isChosen?: boolean }) {
  const words = wordsIn(language);
  return clashes.map(({ key, title, over, places }) => <span key={key} data-mod-against={key} className="mt-3 block">{words.over[over](title)} {isChosen ? words.goes(title, places) : null} {isChosen && hasDraft(key.split("/").at(-1)!) ? words.written : null}</span>);
}

/** What the reader agrees to, or not. Also for a newer version of a mod they have. */
export function Question({ ask, clashes, open, onClose, after }: { ask: Ask; clashes: readonly Clash[]; open: boolean; onClose: () => void; /** Gets the keys once it is answered: the button that opened it goes away then. */ after?: RefObject<HTMLElement | null> }) {
  const isAnswered = useRef(false), [failed, setFailed] = useState(false), [instead, setInstead] = useState(false), answer = async (route: string) => { const heard = await tellHub(route, JSON.stringify({ id: ask.id, checksum: ask.checksum, instead })); setFailed(!heard); isAnswered.current = heard; if (heard) onClose(); };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <AlertDialogPopup data-mod-question={ask.id} finalFocus={() => (isAnswered.current && after?.current) || true}>
        <AlertDialogHeader>
          <AlertDialogTitle>{ask.before ? "Update" : "Install"} “{ask.title}”?</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            {ask.rights.length === 0 ? <p>{ask.before ? "It asks for nothing new." : "It asks for nothing."}</p> : (
              <ul style={{ margin: 0, paddingInlineStart: 18, listStyle: "disc", color: "var(--foreground)" }}>
                {ask.rights.map((right) => <li key={right}>{right}{ask.before && !ask.before.rights.includes(right) ? <strong> (new)</strong> : null}</li>)}
              </ul>
            )}
            <p style={{ marginTop: 12 }}>{ask.before ? `Version ${ask.before.version} is installed, this is ${ask.version}` : `Version ${ask.version}`}, from {shortSource(ask.source)}</p>
            {ask.before && ask.files ? <p style={{ marginTop: 12 }}>{ask.files.length} {ask.files.length === 1 ? "file differs" : "files differ"}: {ask.files.slice(0, FILES).join(", ")}{ask.files.length > FILES ? " and more" : ""}</p> : null}
            <p style={{ marginTop: 12 }}>{ask.before && ask.rights.every((right) => ask.before!.rights.includes(right)) ? "As before: " : null}{ask.warning} Your agent can read its files for you and tell you what it does.</p>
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
          <Button variant="ghost" onClick={() => void answer("/decline")}>Don't {ask.before ? "update" : "install"}</Button>
          <AlertDialogClose render={<Button variant="outline" />}>Later</AlertDialogClose>
          <Button variant={ask.isRisky ? "outline" : "default"} onClick={() => void answer("/install")}>{ask.before ? "Update" : "Install"}</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
