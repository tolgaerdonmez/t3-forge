/**
 * Nothing under check may come up in the browser of whoever works on this computer. Every program finds these before the
 * system's own; they open nothing and write down what was tried, beside themselves: a hub hands few variables on to a
 * plugin's server part, but PATH is one of them. Only a program that names /usr/bin/open in full gets by.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const NO_OPEN = fs.mkdtempSync(path.join(os.tmpdir(), "no-open-"));
/** One address a line. */
export const OPENED = path.join(NO_OPEN, "opened");
for (const name of ["open", "xdg-open", "osascript"])
  fs.writeFileSync(path.join(NO_OPEN, name), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${OPENED}'\necho "A check tried to open: $*" >&2\nexit 1\n`, { mode: 0o755 });
process.env.PATH = `${NO_OPEN}:${process.env.PATH ?? ""}`;
process.on("exit", () => fs.rmSync(NO_OPEN, { recursive: true, force: true }));

/** What was tried since the last look. */
export const triedToOpen = () => { try { const tried = fs.readFileSync(OPENED, "utf8").trim().split("\n"); fs.rmSync(OPENED); return tried; } catch { return []; } };
