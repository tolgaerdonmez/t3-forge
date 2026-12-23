/** Somebody else's mod waits for the user's yes. An agent may bring one; the button to install it is here, where only the user presses. */
import { useState } from "react";
import { Button } from "~/components/ui/button";
import type { Ask } from "../shared/protocol.ts";
import { useHub } from "./hub.ts";
import { Undecided, useAll } from "./Mods.tsx";
import { Question } from "./Question.tsx";

const filesOf = ({ id, checksum }: Ask) => `${id} ${checksum}`;
export function Asks() {
  const asks = useHub().mods.flatMap(({ asks, clashes = [] }) => (asks && !asks.quiet ? [{ ask: asks, clashes }] : [])), isUndecided = useAll().some(({ off }) => off?.asks), /** By its files: others that come while it is open are asked about anew. */ [open, setOpen] = useState<string | null>(null);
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
