# For agents working on this repository

Writing a plugin? You need only [docs/plugins.md](docs/plugins.md). This page is about the host.

**The idea.** T3 Code's code is never edited and not kept here. `upstream.json` names one commit; a build fetches it into `.cache/`, wraps fourteen exports while Vite reads them, and leaves its files as they were. So there is nothing to merge, and following T3 Code stays cheap.

| Folder | What it is | May use |
|---|---|---|
| `seams/` | the attach points: which export, in which file | nothing |
| `host/` | what is added to T3 Code's page | T3 Code, `shared/` |
| `hub/` | hands plugins to the page | `shared/` |
| `api/` | what a plugin's page, list file and server part get; `types.d.ts` is the promise | nothing |
| `shared/` | manifest, messages and name, used by all of them | nothing |
| `cli/` | the commands | everything |
| `plugins/` | samples | `api/` only |
| `patches/` | the last resort, empty | |

## Rules

- **Two borders.** T3 Code to host: `tests/contract.ts` lists what we need. Host to plugin: `api/`. A plugin must not need a change because T3 Code changed.
- **A new place for plugins** needs an entry in `seams/points.ts`, a wrapper in `host/seams.tsx`, a `@point` section in the contract, a behaviour check, and a picture. Prefer small, stable components of T3 Code over big ones. Add one only when a plugin needs it.
- **Without plugins the page is T3 Code's own, pixel by pixel.** `tests/looks/same.spec.ts` holds that.
- **A plugin's mistake never takes T3 Code with it.** Wrap what you add in `Boundary`, check what a plugin sends, and give it a time limit.
- **What a plugin sends is a stranger's.** Clean it before it is drawn (`cleanStatus`, `readAnswer`, `Markup`), and print it with `say`, never `console.log`.
- **API changes** within version 1 only add. Anything else is version 2, and 1 keeps working.
- **What T3 Code saves never holds anything of ours.** Its own page, without us, must find its storage as it left it. `host/tabs.ts` takes our tabs out before T3 Code writes.
- The project's name stands in `shared/brand.ts` alone. No logos of T3 Code.
- Nothing personal in files, samples or pictures.

## Checks

`node cli/main.ts self-check` runs all of them, cheap ones first, and stops at the first failure. Name some to run only those: `unit`, `contract`, `api`, `behaviour`, `same`, `looks`.

| Check | Asks |
|---|---|
| unit | the manifest, the hub's borders, the list's order |
| contract | does T3 Code still have what the host uses, in the same shape? |
| api | does the plugin API keep its promises, without T3 Code? |
| behaviour | every place, live edits, a broken or hanging plugin, with T3 Code's own server and sample threads |
| same | is the page without plugins T3 Code's own, pixel by pixel? |
| looks | our parts against approved pictures |

- The test server has a folder, a home and a port of its own. Never point a check at an installed T3 Code or its `~/.t3`.
- Behaviour is checked in the desktop app's window: its Electron with T3 Code's own files for the address, the content rules, the headers and the bridge (`tests/support/desktop/`). A browser is kinder than that window and missed that it sends no `Origin`; it gets only the places. The rest of the desktop app never starts here, because it would register itself as the computer's T3 Code.
- Look into a plugin's frame only through `t3.frame` and the `expect` of `tests/support/desk.ts`: a frame is replaced with every edit, and Playwright's own `expect` takes that for the end of the page.
- Wait for conditions, never for time. Every check brings its own hub and plugins, so they can run side by side.
- `node tests/checks-of-checks.ts` changes T3 Code's code the way an update might and shows which check notices. Run it after changing the checks.

## When T3 Code changed

The daily run on GitHub opens an issue. Locally: `node cli/main.ts self-check --t3 v0.1.18` (or `newest`, or `main`).

1. The failure names the attach point. `node cli/main.ts changes <point> v0.1.18` shows what T3 Code changed there.
2. Adapt `seams/`, `host/` or the contract. Keep it working for one version: the pinned one.
3. When all checks pass, `self-check --t3 v0.1.18 --pin` writes the new version into `upstream.json`.
4. Changed pictures: look at them before you approve them. The approved ones come from GitHub's Linux, as the artifact of the failed run.
