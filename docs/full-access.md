# Mods with full access

Most mods are pages of their own, shut in: [mods.md](mods.md). A mod with full access is the other kind. Its script runs in T3 Code's own page and uses T3 Code itself: its buttons, its stores, its router, its calls to the server. It can do everything the user can do in T3 Code, and with that on their computer. There is no fence inside; the yes before Install is the only one.

Take it when a page of its own isn't enough: to start or change threads, to put something into the middle of T3 Code, to use its parts. Take the other kind for everything else. It asks for less trust, and T3 Code's updates never touch it.

```sh
node cli/main.ts new my-mod --full     # a working one: a page that lists the threads and starts one
node cli/main.ts check my-mod          # does T3 Code have everything it uses?
```

```json
{ "api": 1, "title": "Board", "icon": "layout-dashboard", "version": "0.1.0", "access": "full", "main": "main.tsx", "places": { "page": "main" } }
```

`main` is TypeScript or JavaScript, with JSX. It may import the mod's other files, `.css` as text, and pictures as addresses. There is nothing to build: save, and it is on screen after about half a second. A half-written message stays; what your own components kept in their state doesn't.

## What the script gets

```tsx
import type { T3 } from "t3-forge";

export default (t3: T3) => {
  // … and may give back a function that tidies up, for the next edit or when it is switched off.
};
```

| | |
|---|---|
| `t3.call(name, input, environmentId?)` | asks T3 Code's server, by the name of T3 Code's own call. Of this computer, unless you name another |
| `t3.place(place, Component)` | draws a place that says `"main"` in `mod.json`: `page`, `panel`, `modal`, `card`, `top`, `start`. It gets `input`, for a card, and `opened`. Other places take a file, as always |
| `t3.wrap(Part, (Original) => (props) => …)` | puts something around a component of T3 Code, or instead of it |
| `t3.mount(Component)` | a component that is always there, for what listens or lies over the page |
| `t3.open(place)`, `t3.close()`, `t3.useIsOpen()` | the mod's own page, tab or window; `useIsOpen()` is true while its page or window is shown, or its tab is in front |

## First: ask the server

Everything T3 Code does with threads, it does by a call to its server, and these calls have names. **Start here.** In the 8 weeks before this was written not one of the 202 names went away. Everything else in T3 Code changes much faster.

```tsx
const { threadId } = await t3.call("orchestration.launchThread", {
  commandId: CommandId.make(crypto.randomUUID()), projectId, title: "Tidy the docs", modelSelection, runtimeMode, interactionMode: "default",
  workspaceStrategy: { type: "root" }, initialMessage: { text: "Look for dead links", attachments: [] },
}, environmentId);
```

The names and what each one wants are in T3 Code's source, `packages/contracts/src/rpc.ts`. `check` prints where that source lies on this computer. It knows the shape of every input from T3 Code's own types, so it names a wrong field before you see an error in the window. Those are warnings, not problems: `check` still says `ok`, so fix them too.

An agent that is started works with the user's rights and costs their money. Do it after a press, take their own model and permissions from a thread or a project, and show what will be sent.

## Then: T3 Code's own parts

Import them by the names T3 Code's own source uses. They are the same modules, not copies, so stores are filled and buttons look right in every theme.

```tsx
import { Button } from "~/components/ui/button";
import { useVisibleThreadShells } from "~/state/entities";
import { SidebarThreadHeader } from "~/components/sidebar/SidebarThreadHeader";

t3.wrap(SidebarThreadHeader, (Original) => (props) => <><Original {...props} /><Button size="sm">Mine</Button></>);
```

- **`~/components/ui` first.** It changes least. `~/state` and `~/hooks` come next, single components last.
- **Wrap the smallest part that does.** Always draw `Original` unless you mean to replace it: another mod may have wrapped it, too, and T3 Code may change what it needs.
- **A function or a hook** can be wrapped as well. `mod.json` names it, as here the list behind `@` and `/`: `"wraps": ["~/components/chat/useComposerMenuItems#useComposerMenuItems"]`. This one is in every page; for others the page is built once more.
- **Most of it is in the page already:** all of `~/components/ui`, `~/components/sidebar`, `~/hooks` and `~/state`, and what T3 Code loads at its start. If you import something else, the mod says so, and `node cli/main.ts update` builds the page with it: about half a minute and one reload. `status` leads there.
- Packages that T3 Code brings can be imported, `react`, `lucide-react` or `effect`. Others can't; copy the file in.

## When T3 Code changes

A mod leans on what it imports, and on nothing else. That is looked at three times: by `check`, with T3 Code's own type check; when the page starts; and every day on GitHub for the [public mods](publishing.md). If a name is gone, only that mod stays off, and it says "It uses `x` from ~/y, which this T3 Code doesn't have". Expect a small repair every few weeks for a mod with a hundred names. A name that stays and means something else is found by nobody but you.

**A mistake of yours** doesn't take T3 Code along. Where a part of yours throws, T3 Code's own is back. If the script never finishes starting, that window stands still; the next one starts without such mods and says why, and tries again after an edit. A script that hangs after it has started takes its window with it: close that window, then switch the mod off from outside with `node cli/main.ts off my-mod`.
