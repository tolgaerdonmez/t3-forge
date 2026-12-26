# Write a mod

A mod is a folder with a `mod.json` and a few web files. No build, no dependencies. Save a file and it is on screen; what the reader was typing stays.

This page is about mods whose pages are shut in. One that has to work inside T3 Code itself, to start threads or change its parts, is written as in [full-access.md](full-access.md).

For a complete real-world example, see [super-home](https://github.com/tolgaerdonmez/super-home): its [`superagents`](https://github.com/tolgaerdonmez/super-home/tree/main/orchestrators/t3/mods/superagents) and optional [`decisions`](https://github.com/tolgaerdonmez/super-home/tree/main/orchestrators/t3/mods/decisions) mods show a server part, settings, sample data, several places and tests.

You need Node 26. Mods and their data live in `~/.t3-forge`, or in the folder that `T3_FORGE_HOME` names; then every command and the hub need to see it.

```sh
node cli/main.ts new my-mod     # a working one, in ~/.t3-forge/own/my-mod
node cli/main.ts check my-mod   # opens it in every place and size, names mistakes, takes pictures: look at them
node cli/main.ts list           # what the running hub says about every mod
```

`check` runs the mod, also its `server.js`, so read somebody else's before. It never touches the reader's data. It fills the mod with `sample/data/` from its folder, and a card with `sample/input.json`. Make some, so the pictures show something.

## mod.json

```json
{
  "api": 1,
  "title": "Inbox",
  "icon": "inbox",
  "version": "1.0.0",
  "places": { "card": "card.html", "panel": "inbox.html", "page": "inbox.html", "list": "threads.js" },
  "server": "server.js",
  "uses": ["threads", "open-thread", "network:api.example.org"]
}
```

All but `server`, `uses`, `conflicts`, `languages` and `forge` is needed, with at least one place. `icon` is [a name](../shared/icons.json). The folder's name is the mod's id: small letters, digits, dashes.

| Place | Where | Size |
|---|---|---|
| `card` | in a message, where an agent writes a `mod` code block | the width of the chat, as high as its content |
| `panel` | a tab in T3 Code's right panel, beside browser, terminal and files. A click on the mod's button opens it, another closes it | as wide as the reader makes the panel, from about 320 |
| `modal` | a large window in the middle, from the menu of the mod's button, or by `t3.open("modal")` | up to 1400 × 940; on a phone the whole width |
| `line` | unfolds over the chat from the line above the writing box: [see below](#the-line-above-the-writing-box) | the width of the box, as high as its content up to half the window |
| `page` | instead of the chat, by ⌘ or Ctrl and a click on the mod's button, or from its menu; in a narrow window always | the rest of the window |
| `start` | [what a phone shows first](#the-start-page-on-a-phone), and one press away from everywhere there | the whole window below T3 Code's bar |
| `top` | at the top of the sidebar, above the threads; it steps aside while the reader searches | 240 wide, 190 at the narrowest, as high as its content, 240 at most |
| `list` | arranges and draws the thread list | see below |
| `beside` | a drawing beside a thread's latest answer | 43 wide, 34 high at most: [see below](#beside-the-latest-answer) |
| `settings` | beside the thread list, from **Customize…** in T3 Code's filter button or from [the menu of a row](#menu-and-order-of-the-rows); for a mod with a `list` | up to 440 wide, as high as its content |

**The mod's button** stands at the bottom of the sidebar, in one row with T3 Code's own: `icon` with the number from `status` on it, and `title` where the pointer rests. It is there for a mod with a `panel`, `modal` or `page`, and on a phone for one with a `start`. The right mouse button, or Shift+F10, gives a menu with each place. Many mods go on in a second line.

**Languages.** `"languages": { "de": { "title": "Fragen" } }` gives the title in other languages of T3 Code. `status` takes the same: `languages: { de: { line: "…", action: "…" } }`. Pages and list files read `t3.language`; it is always one of the languages T3 Code itself has.

`api` stays 1 for as long as nothing breaks: see [what stays](publishing.md#what-stays-and-what-to-write-down). `"forge": ">=0.2"` is for a mod that uses something newer than that number.

`uses` names what the mod asks T3 Code for. Anything else is refused, and the refusal says what to add.

- **The tab** stays in the thread where the reader opened it, like T3 Code's own tabs. Open in several threads it is the same page in all of them: nothing in it starts over, `t3.thread` changes.
- **The window** closes with Escape, ✕ and a click beside it. Its page has the keys from the start. Call `preventDefault()` on an Escape you use yourself, and leave the 44 pixels in the top right corner free for ✕. Text in fields with an `id` or `name` is there again next time.
- A place you have no file for shows the nearest one: without `modal` the window shows `page` or `panel`. Where T3 Code has no right panel, as beside its list of pull requests, the button opens the page.

## Pages: card, panel, modal, line, page, top

```html
<!doctype html>
<meta charset="utf-8">
<link rel="stylesheet" href="@base.css">
<script src="@page.js"></script>
<h1 id="title"></h1>
<script type="module">
t3.on("questions", (questions) => { title.textContent = `${questions.length} open`; });
</script>
```

`@page.js` gives you `t3`. Load it before your own code, and your own code as `type="module"`, or the browser hides its mistakes. `@base.css` gives you T3 Code's own buttons, fields, cards and icons: [how a mod looks like T3 Code](design.md).

| | |
|---|---|
| `t3.call(name, input)` | runs a function of `server.js`, gives back its result, or fails with its error. See below |
| `t3.on(topic, watch)` | hears what `server.js` sends; the last value arrives at once |
| `t3.input` | a card's `input` from the message |
| `t3.thread` | `{ environmentId, threadId }` of the open thread, or null |
| `t3.language` | T3 Code's own language, like `en`, `de` or `pt-BR` |
| `t3.onContext(watch)` | runs now and when colors, input, language or the open thread change |
| `t3.threads.list()` | the threads of every project, in T3 Code's order; of the settled ones those it has loaded. Uses `threads` |
| `t3.threads.open(thread)` | opens one. Uses `open-thread` |
| `t3.threads.send(thread, text)` | writes to its agent as the reader would; an agent that works reads it afterwards. Only right after the reader pressed something in your page, one message for each thread and press, so show the text first. Uses `send-messages` |
| `t3.usage()` | what agents cost `today` and in the last seven days (`week`), and the `limits` of each service, as far as T3 Code knows, with every service it counts, also those left out of its Usage page by the filter there. `today` and `week` are null when it can't say. Ask again every minute at most: costs are read anew every three, and only while the window is seen. Names no account, computer or project. Uses `usage` |
| `t3.openLink(url)` | opens a web address in T3 Code's browser, or in the system's where it has none. Only right after a press in your page. Uses `open-link` |
| `t3.open("panel")`, `"modal"`, `"page"` | opens this mod there |
| `t3.open("page", { mod: "inbox", thread, entry })` | opens another mod, which hears `thread` in `t3.onOpen` as if its line there had been pressed, and `entry`, if you give one: a short text that says what was pressed, like the id of a question. Only right after a press in your page. Uses `open-mods` |
| `t3.close()` | closes the window, tab, page or line this runs in |
| `t3.pictures([{ src, name }], index)` | shows pictures large over the whole window, with zoom and the next one. `src` is a `data:image/…` address |
| `t3.onOpen(({ thread, action, entry }) => …)` | runs when the reader opens the mod, also when it is open already. `thread` is the one whose line was pressed, or null from the sidebar; `action` is true if they pressed the button at the line's right. In `settings`, `entry` is the entry of the row's menu that opened them, and `thread` that row's; opened by another mod, it is what that one names |
| `t3.status({ count, line, action })` | see below, for a mod without `server.js` |

- A call that isn't taken within 6 seconds is never run, so no press works minutes later. It fails with an error whose `name` is `NotSentError`. Catch it and say so in your page; if you don't, T3 Code writes "Not sent" at the page's end. A call that was taken has 30 seconds.
- `t3.input` and `t3.thread` are null until T3 Code has answered. Read them inside `onContext`, which runs as soon as they are there.
- Colors, sizes and fonts are CSS variables: `--foreground`, `--muted-foreground`, `--border`, `--primary` and [the others](design.md#variables). Use them, and every theme, light and dark work.
- Give fields an `id` or `name`. Then typed text outlives your edits, and the reader goes on typing.
- The page is shut in: no storage, no links or forms to other addresses, no access to T3 Code's window. It loads its own files, and reaches the hosts in `uses` by `https://` and `wss://`: each one named as `network:api.example.org`, no `*` and no other port. Keep state in `server.js`.
- `t3.onOpen` tells about the reader, not about your own `t3.open`. A page that opens another one, like a `top` its `panel`, says what was pressed through `server.js`.
- Another mod with `open-mods` can open yours, and `t3.onOpen` sounds the same then. So only show something there. What changes, sends or deletes waits for a press in your own page.

**A card** appears where an agent writes this into a message:

````
```mod
{"mod": "inbox", "input": {"id": "name"}}
```
````

Without the mod, readers see the code block. Say in your mod's README what an agent has to write.

## server.js

Runs on the reader's computer, in a process of its own, with all of the reader's rights. Leave it out if you need none. It can import Node's modules, and TypeScript works, too.

```js
export default ({ dataDir, send, status, watch }) => {
  watch(dataDir, () => {                       // now, and after every change in the folder
    send("questions", readAll(dataDir));       // to every open page
    status({ count: 2, line: "2 questions wait for you", action: "Show" });
  });
  return { answer({ id, option }) { /* t3.call("answer", { id, option }) ends here */ } };
};
```

- `dataDir` is the mod's own folder, `~/.t3-forge/data/<id>/`. It outlives updates. Files there are the simplest way for agents to talk to a mod: the agent writes one, `watch` brings it on screen.
- `status`: `count` is the number in the sidebar, `line` a line above the writing box, `action` the name of a button at its right. Leave a part out to clear it.
- **A line for one thread:** `status({ count: 3, threads: { [threadId]: { line: "2 wait here", action: "Start" } } })`. Above that thread's writing box it stands instead of `line`; `{}` shows nothing there.
- `threads((list) => …)`: T3 Code's threads, see [below](#follow-the-threads).
- Throw an `Error` in a function and the page gets its message. A call has 30 seconds.
- Check what comes in: a card's input was written by an agent.
- It starts again when its file, or one it imports, changes. Data belongs into `dataDir`; `watch` tells you about that.
- Bring what you need as plain files. `check` and `install` refuse links, and npm puts some into `node_modules/.bin`.
- If it stops, it starts again up to three times, and a warning in the sidebar says why, with file and line. What it prints goes to `~/.t3-forge/log/<id>.log`.

### The line above the writing box

With a `line` file in `places`, the reader unfolds it from the line. It slides over the chat, and nothing there moves.

- **The pointer rests on the line:** it unfolds, and folds again when the pointer has left both. Whoever only passes over or is typing sees nothing of it, and it gets no keys. Once the reader has pressed something in it, it stays.
- **A press on the line,** with the mouse, a finger or the keyboard: it unfolds, gets the keys and stays until the next press on the line, Escape or `t3.close()`.
- **`action`** is for one step further. Its button unfolds the same file, and `t3.onOpen` hears `action: true`: begin at the first thing that waits, for example. It leaves while that is open. Without `action` there is no button, and none is needed to unfold.

```js
t3.onOpen(({ thread, action }) => (action ? showFirst(thread) : showList(thread)));
```

**Something new can show itself.** With `"show-itself"` in `uses`, add `show` to a line of `status`: `threads: { [threadId]: { line: "1 waits", show: { id: "colour", seconds: 15 } } }`. If the reader has that thread open when a new `id` comes, the line unfolds, and `t3.onOpen` hears `show: "colour"`: show that one.

- It folds again after `seconds`, 3 to 300. A thin bar tells how long. The time stands still while T3 Code isn't in front, and ends for good once the reader turns to it: with the pointer, the wheel, the keys or a press.
- For half a second after it is there, or has grown, a press goes to the chat below: the reader meant that.
- It gets no keys, and with `writing-box` not the box either, until the reader presses something in it. What they were typing stays their message, and Enter sends it to their agent.
- What was there when they opened the thread doesn't show itself, nor does an `id` a second time. While something is unfolded, or the window or a page is open, a new one only changes the line. So always name the newest.
- Let the reader switch it off.

Without a `line` file a press on the line or on the button opens the panel, and nothing unfolds. `thread` says for which thread, so you can show that part. Leave the reader a way to all of it: `t3.open("panel")` from a `line` file opens the tab for the same thread.

### An answer in the writing box

A question in a `line` file needs no field of its own: like T3 Code's own questions it can have the writing box below. With `"writing-box"` in `uses`:

```js
const ask = (question) => t3.writingBox.take({ key: question.id, options: question.options.length, ready: chosen !== null, back: hasOneBefore, step: 2, steps: 5 }, {
  change(has) { /* false: T3 Code asks something itself. Show a field of your own until true comes */ },
  async send(text, key) { await t3.call("answer", { key, option: chosen, text }); },   // empty box once this is done; if it throws, the words stay
  choose(index) { /* ⌥1 to ⌥9 in the box */ },
  back() { /* T3 Code's button "Previous" */ },
});
```

- **Call `take` again whenever something changes**, with `null` when nothing is asked. `ready` says that it can be sent without a word. `step` and `steps` stand on the line as "2/5".
- **The box says what it is for**, in T3 Code's own words, and its button reads "Submit answer". A message the reader had begun waits and is back afterwards. What they wrote for a question and didn't send waits for that `key`, until the window is loaded again.
- **You never see the box**, only what the reader sends from it. `t3.writingBox.focus()` puts the keys there, `t3.writingBox.send()` is for Enter in your page: it sends if the box is empty and the question `ready`, and otherwise puts the keys there. Both only right after a press in your page.
- **Unfolded by the pointer alone you don't have it yet**, and `change` comes with the press. The same after the reader wrote to their agent while your line was open: `change(false)`, until they press your line or something in your page. T3 Code's own questions, approvals and a message that is being edited go first.
- Pictures, files and `/side` don't go into an answer; T3 Code says so.

### Follow the threads

With `"uses": ["threads"]` a server part hears what goes on in T3 Code, instead of asking by the clock:

```js
export default ({ threads, status }) => {
  threads((list) => {                          // now, and after every change
    status({ count: list.filter((thread) => thread.status === "waiting-for-you").length });
  });
};
```

- You get the whole list each time, with the fields of [the thread list](#the-thread-list), at most once a second and only when something in it changed. Keep the last one to see what is new: a thread that began, ended or wrote has another `status` or `activeAt`.
- It holds the threads of every project, whatever the sidebar shows at the moment: also those a tag hides, and those that agents started under another (`parent` names it). Of the settled ones it holds the last 200 that T3 Code has loaded; archived ones never.
- It comes from T3 Code's window. While none is open nothing arrives: the last list stays as it was, and a part that starts then gets that old one. So silence doesn't mean that nobody works. Before you do something that can't be undone, have the reader press a button: then a window is open.

## The start page on a phone

```json
"places": { "start": "home.html" }
```

With a `start` file a mod is what a phone shows when T3 Code opens there: in a window up to 767 pixels wide, or on a phone that lies on its side. In T3 Code's bar, beside its button for the sidebar, stands a button with the mod's icon and the number from `status`; it leads there from every thread and page, and a second press leads back.

- **On a computer nothing of it shows.** Add a `page` as well if it should open there, too.
- It comes on every opening: when the page loads, and when somebody is back in a chat after more than a minute. What they were writing stays in that chat, one step back. Who was in a mod's page goes on there, and whoever follows a link to a thread gets that thread.
- The page starts over each time it opens. Keep it quick, and stop what moves while `document.hidden`.
- Several mods may have one. The first one is it until [the user says otherwise](#on-off-and-two-that-dont-fit-together).

## The thread list

```js
export default {
  controls: [{ id: "show", label: "Show", options: { all: "All threads", mine: "Waiting for me" } }],
  list(threads, view) {
    return threads.map((thread) => ({ id: thread.id, hidden: view.show === "mine" && thread.status !== "waiting-for-you" }));
  },
};
```

`list` gets T3 Code's own list and returns what should differ, in the order it should have. A thread you leave out stays as T3 Code has it. T3 Code's list comes back when `list` throws, or needs more than 3 seconds.

| A thread has | |
|---|---|
| `id`, `threadId`, `environmentId`, `title`, `project`, `group`, `model`, `branch` | |
| `projectIcon` | the sign the reader chose for the project, like `groupIcon`. Null without one: then T3 Code shows a picture from the project's folder, or two letters |
| `groupId`, `groupIcon` | the id stays when the group gets another name. Its picture is `{ kind: "lucide", name, color }`, `{ kind: "emoji", emoji }` or `{ kind: "monogram", text, color }`. Null without one. All three are null while **Thread groups** is off in T3 Code's settings, under Labs |
| `harness`, `device` | what runs it and on which computer, by the names T3 Code shows |
| `link` | a Markdown link to the thread, as T3 Code writes it: for a message to an agent |
| `status` | `working`, `waiting-for-you`, `failed`, `idle` |
| `unseen` | its agent finished and the reader hasn't opened it since. T3 Code marks it "Done" |
| `section` | `pinned`, `active`, `working`, `snoozed`, `settled` |
| `folder`, `projectFolder` | where its agent works, a worktree or the project's own folder, and the project's. Null for a thread on another computer |
| `parent` | the `id` of the thread whose agent started it, or null |
| `createdAt` | when it was started |
| `askedAt` | when the reader last wrote in it, or null |
| `activeAt` | when something last happened in it. One that is `waiting-for-you` has waited since then, one that is `idle` has been done since then |
| `pinned` | |

| An answer may have | |
|---|---|
| `under` | the id of the thread it stands under |
| `hidden`, `section` | |
| `color` | a line at the row's edge |
| `after` | markup below T3 Code's own row |
| `html` | markup instead of the lines in T3 Code's row. The row stays T3 Code's: hover card, click, menu, renaming, choosing several, dropping files, dragging, keyboard |
| `movable`, `stays`, `menu` | [see below](#menu-and-order-of-the-rows) |

- `jumps(threads, view)` (optional) returns up to nine thread ids from `threads`, in displayed order: T3 Code's `thread.jump.1..9` shortcuts open them instead of the rows T3 Code would count. Drafts, other rows and numbers with no entry keep T3 Code's own jump. While a mod names jumps, its rows show the shortcut bound for their entry and other rows show no jump hint. It runs right after `list()`, on hosts that know it; an older host ignores it.
- Markup is cleaned: no scripts, links or addresses. **Escape titles**, they can hold `<`. Its styles come from a `.css` file with the name of the list file, and reach only your markup.
- `data-t3` marks where T3 Code draws its own things in your row. What you write inside stands there when it has nothing to draw:
  - `<b data-t3="title">…</b>`: the field for renaming, in your title's place, letters and height. Let the element take the free width. Without it the field lies over the row.
  - `data-t3="project"`: the logo of the thread's project as in T3 Code's own rows, 16 pixels, with what T3 Code shows for a project without one. It has no name for screen readers; give the element around it one.
  - `data-t3="harness"`, `data-t3="device"`: the icons, with the name as tooltip.
  - `data-t3="time"`: how long ago something happened, in the reader's language, or T3 Code's Done mark for a thread that finished and wasn't looked at. Both go on by themselves.
  - `data-t3="actions"`: under the mouse, T3 Code's buttons to snooze and settle, and always its pin and the pen of a draft. A row that `stays` has only the last two. Put it right after the time: that goes while the buttons are there, and the title gives way.
- `data-toggle="closed:x"` on an element flips `view["closed:x"]` on a click. Both this and the choices in `controls` are kept.
- `controls` are menus in T3 Code's filter button, beside the search; the choice is `view[id]`, the first option is where it starts. While another is chosen the button has T3 Code's mark, so nobody wonders where threads went. Say `marks: false` for a menu that hides none, like an order.
- `t3.on`, `t3.call` and `t3.language` work here, too. For a `settings` page, save in `server.js` and `send` the result: the list follows at once. After new data, call `t3.refresh()`.
- Only one mod with a `list` [can be on](#on-off-and-two-that-dont-fit-together). When it fails, a line above the list says so.

### Menu and order of the rows

```js
export default {
  controls: [{ id: "sort", label: "Sort", marks: false, options: { t3: "T3's order", mine: "My order" } }],
  list: (threads, view) => inOrder(threads, view.sort).map(({ id }) => ({ id, movable: true, menu: [{ id: "color", label: "Color…", opens: "settings" }] })),
  onMove({ id, before, after }) { /* keep it, then */ return { sort: "mine" }; },
  onMenu(entry, id) { /* "color" was chosen on that thread */ },
};
```

- `movable: true` lets the reader put a row elsewhere among the movable ones of its section: by dragging, with Alt or Option and the arrow keys, or by "Move up" and "Move down" in its menu. Rows that stand `under` it go along. Let the movable ones stand together, others don't step aside.
- `stays: true` keeps a thread from being settled, snoozed or archived by accident: T3 Code's entries for it leave the menu, its buttons the row, and its shortcut, a drag to Settled and several chosen threads leave that one out. Deleting stays, and so do other devices and agents: a thread they settled comes to `list` with `section: "settled"`, and stands where you say.
- `onMove` gets the row's `id`, the one it now stands `before` and the one it stands `after`; one of them is null at an end. The order is yours to keep: change your own list there, save it with `t3.call`, and answer the next `list` in it.
- `menu`: up to 8 entries in the menu of the row, as a group of their own. A press runs `onMenu`. With `opens: "settings"` it also opens your settings, whose page hears `entry` and `thread` in `t3.onOpen`.
- What `onMove` or `onMenu` returns chooses in your own menus.
- T3 Code's own drags stay: into the writing box, to Settled for rows that don't stay, and to Pinned for rows that aren't movable; those are pinned from their menu. Its own order can't be changed while a mod arranges the list.

## Beside the latest answer

```js
// "places": { "beside": "beside.js" }
export default {
  beside: (thread) => (thread.project === "garden" ? `<i class="${thread.status}">❀</i>` : null),
};
```

`beside` runs for each thread whose chat is open, with the same fields as in the list, and again when one of them changes. It gets nothing of what is said there. Return markup, or null to leave that chat as T3 Code has it.

- The drawing stands left of the thread's latest answer and scrolls with it. While the thread works on the next one, it stands at the line "Working for …", and with the first words it moves beside them.
- The whole chat of such a thread makes room for it, 43 pixels, so text never jumps. A drawing for some moments only would move everything each time: return something quiet instead of null.
- It is 43 pixels wide and 34 high at most, as high as an answer of one line; the rest is cut. Leave a few pixels at the edges for what moves, and move it in `steps()`: a flowing animation draws with every frame of the screen, in the list as well.
- Markup is cleaned as in the list, and its styles come from `beside.css` in the same way. `t3.on`, `t3.call`, `t3.language` and `t3.refresh()` work here, too. Nothing in it can be clicked, and screen readers skip it: it may only repeat what stands elsewhere.
- Several mods may have it, and one of them [draws](#on-off-and-two-that-dont-fit-together).

## On, off, and two that don't fit together

The user switches mods on and off in T3 Code's **Settings → Mods**. One that is off isn't there: nothing of it runs or shows. Its files and its data stay, and so does text somebody typed into a field with an `id` or a `name`, until the window reloads.

Cards, tabs, lines and what stands above the threads may come from any number of mods at once. Two can't be on together when

- both have a `list`,
- both have the same name, like an installed one and your copy of it,
- one of them says so: `"conflicts": ["other-name"]` in `mod.json`. Only for what nobody else can see, like two that write the same file.

The one that comes second is switched off and asks: “Use this one instead?” So is one that you edit until it wants what another has; take that out again, and it comes on by itself. Your new mod shows nothing? `status` says whether it is off, and why. Ask the user which one they want before you run `node cli/main.ts on <name> --instead`.

`beside` and `start` are shared: both mods stay on, and whoever was there first shows there until the user says otherwise in Settings → Mods, or you do for them with `on <name> --beside` or `--start`. Take `beside` only if your mod needs it, and let the reader switch it off in your own settings: return null, and the chat has no room for it either.

## When something is wrong

A mod with a mistake shows a warning in the sidebar. Its panel, window or page says what is wrong, with a button that copies it for the reader's agent; `list` and the log have it, too. T3 Code and the other mods go on.

The warning goes with the next edit. A mistake your page makes while `t3.on` hands it a value goes with the next value of that topic, so damaged data can be repaired without an edit. A server part that gave up starts again when a file in its `dataDir` changes.

Every type is in [api/types.d.ts](../api/types.d.ts). Samples to copy from: [inbox](../mods/inbox) (card, panel, number, line), [plan](../mods/plan) (a page an agent edits while you comment), [families](../mods/families) (thread list).

## Give it to others

[publishing.md](publishing.md): any public git repository will do, and new versions reach whoever has it.

An installed mod is locked: if one of its files changes later, it doesn't load. So it must keep nothing in its own folder. To change somebody else's, read all of it and copy it to `own/`: there it runs without a question, and wins over the installed one of the same name.

`check` starts a mod, so it refuses those that are installed or wait for a yes. Read any other that isn't yours first. How a mod comes in, and whose yes it needs, is in [for-agents.md](for-agents.md#install-a-mod).
