# Changes

## 0.2.0, not released yet

For T3 Code 0.1.17.

- Mods with full access: `"access": "full"`. Their script runs in T3 Code's own page, with T3 Code's own parts and its calls to the server by name. They can start threads, go around any part of T3 Code, and be edited live. The question before Install says what that means. `new --full` starts one, `check` names what T3 Code doesn't have, and [full-access.md](docs/full-access.md) is the guide.
- `t3.usage()`, with the right `usage`: what agents cost today and in the last seven days, and how much of each service's limits is used.
- A mod's page may run WebAssembly: `'wasm-unsafe-eval'` is in its CSP, so Shiki Markdown and code highlighting work in sandboxed mods.

## 0.1.0

For T3 Code 0.1.17.

- Places for mods: a card in a message, a line above the writing box, a side panel, a page, an entry in the sidebar, the thread list.
- Mods are written and changed while T3 Code is open.
- `status` says what works and what to do next; every command answers agents with `--json`.
- `service install` keeps the hub running and the page up to date, on macOS and Linux; on T3 Code's nightlies at most once a day.
- `install` brings somebody else's mod from this project, a folder or a repository; you say yes in T3 Code's window.
- `new` and `check` for writing one.
- The page with mods in a phone's browser, at an address of your own, for whoever is signed in to T3 Code.
- `start`: a page that a phone shows first, on every opening, with a button in T3 Code's bar that leads there. With several, the first one stays it until you choose another. `open-mods`: a mod may open the page of another one you press on.
- Mods are switched on and off in T3 Code's settings. Two that can't be on together never are: the second one asks.
- New versions of this project and of installed mods are looked for once a day and stand in T3 Code's settings. `upgrade` brings the first, and goes back if it doesn't work; you press Update for the others.
- `new --with-workflow` checks a mod on GitHub. `"forge": ">=0.2"` in `mod.json` names the oldest version a mod works with.
- Samples: inbox, plan, families.
