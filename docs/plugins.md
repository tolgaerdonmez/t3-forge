# Write a plugin

A plugin is a folder with a `plugin.json` and a few web files. No build, no dependencies. Save a file and it is on screen; what the reader was typing stays.

You need Node 26. Plugins and their data live in `~/.t3-plugins`, or in the folder that `T3_PLUGINS_HOME` names; then every command and the hub need to see it.

```sh
node cli/main.ts new my-plugin     # a working one, in ~/.t3-plugins/own/my-plugin
node cli/main.ts check my-plugin   # opens it in every place and size, names mistakes, takes pictures: look at them
node cli/main.ts list              # what the running hub says about every plugin
```

`check` runs the plugin, also its `server.js`, so read somebody else's before. It never touches the reader's data. It fills the plugin with `sample/data/` from its folder, and a card with `sample/input.json`. Make some, so the pictures show something.

## plugin.json

```json
{
  "api": 1,
  "title": "Questions",
  "icon": "◆",
  "version": "1.0.0",
  "places": { "card": "card.html", "panel": "inbox.html", "page": "inbox.html", "list": "threads.js" },
  "server": "server.js",
  "uses": ["threads", "open-thread", "network:api.example.org"]
}
```

All but `server`, `uses` and `languages` is needed, with at least one place. The folder's name is the plugin's id: small letters, digits, dashes.

| Place | Where | Size |
|---|---|---|
| `card` | in a message, where an agent writes a `plugin` code block | the width of the chat, as high as its content |
| `panel` | beside the chat, from the entry in the sidebar | 380 wide |
| `page` | instead of the chat, by ⌘ or Ctrl and a click on the entry, or ⤢ in the panel; on a phone always | the rest of the window |
| `top` | at the top of the sidebar, above the threads; it steps aside while the reader searches | 240 wide, 190 at the narrowest, as high as its content, 240 at most |
| `list` | arranges and draws the thread list | see below |
| `settings` | beside the thread list, from a button above it; for a plugin with a `list` | up to 440 wide, as high as its content |

**Languages.** `"languages": { "de": { "title": "Fragen" } }` gives the title in other languages of T3 Code. `status` takes the same: `languages: { de: { line: "…", action: "…" } }`. Pages and list files read `t3.language`; it is always one of the languages T3 Code itself has.

`uses` names what the plugin asks T3 Code for. Anything else is refused, and the refusal says what to add.

## Pages: card, panel, page, top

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

`@page.js` gives you `t3`. Load it before your own code, and your own code as `type="module"`, or the browser hides its mistakes. `@base.css` is a plain start in T3 Code's colors.

| | |
|---|---|
| `t3.call(name, input)` | runs a function of `server.js`, gives back its result |
| `t3.on(topic, watch)` | hears what `server.js` sends; the last value arrives at once |
| `t3.input` | a card's `input` from the message |
| `t3.thread` | `{ environmentId, threadId }` of the open thread, or null |
| `t3.language` | T3 Code's own language, like `en`, `de` or `pt-BR` |
| `t3.onContext(watch)` | runs now and when colors, input, language or the open thread change |
| `t3.threads.list()` | the threads of every project, in T3 Code's order; of the settled ones those it has loaded. Uses `threads` |
| `t3.threads.open(thread)` | opens one. Uses `open-thread` |
| `t3.threads.send(thread, text)` | writes to its agent as the reader would; an agent that works reads it afterwards. Only right after the reader pressed something, so show the text first. Uses `send-messages` |
| `t3.open("panel")`, `t3.open("page")` | opens this plugin there |
| `t3.status({ count, line, action })` | see below, for a plugin without `server.js` |

- `t3.input` and `t3.thread` are null until T3 Code has answered. Read them inside `onContext`, which runs as soon as they are there.
- Colors are CSS variables: `--background`, `--foreground`, `--muted-foreground`, `--card`, `--border`, `--primary`, `--primary-foreground`, `--accent-surface`, `--destructive`, `--warning`, `--success`, `--radius`, `--font-sans`, `--font-mono`. [All of them](../cli/stand/themes.json). Use them, and light and dark both work.
- Give fields an `id` or `name`. Then typed text outlives your edits, and the reader goes on typing.
- The page is shut in: no storage, no links or forms to other addresses, no access to T3 Code's window. It loads its own files and the hosts in `uses`. Keep state in `server.js`.

**A card** appears where an agent writes this into a message:

````
```plugin
{"plugin": "inbox", "input": {"id": "name"}}
```
````

Without the plugin, readers see the code block. Say in your plugin's README what an agent has to write.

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

- `dataDir` is the plugin's own folder, `~/.t3-plugins/data/<id>/`. It outlives updates. Files there are the simplest way for agents to talk to a plugin: the agent writes one, `watch` brings it on screen.
- `status`: `count` is the number in the sidebar, `line` a line above the writing box with a button named `action` that opens the panel. Leave a part out to clear it.
- `threads((list) => …)`: T3 Code's threads, see [below](#follow-the-threads).
- Throw an `Error` in a function and the page gets its message. A call has 30 seconds.
- Check what comes in: a card's input was written by an agent.
- It starts again when its file, or one it imports, changes. Data belongs into `dataDir`; `watch` tells you about that.
- Bring what you need as plain files. `check` and `install` refuse links, and npm puts some into `node_modules/.bin`.
- If it stops, it starts again up to three times, and ⚠ says why, with file and line. What it prints goes to `~/.t3-plugins/log/<id>.log`.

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
| `harness`, `device` | what runs it and on which computer, by the names T3 Code shows |
| `link` | a Markdown link to the thread, as T3 Code writes it: for a message to an agent |
| `status` | `working`, `waiting-for-you`, `failed`, `idle` |
| `section` | `pinned`, `active`, `working`, `snoozed`, `settled` |
| `folder`, `projectFolder` | where its agent works, a worktree or the project's own folder, and the project's. Null for a thread on another computer |
| `parent` | the `id` of the thread whose agent started it, or null |
| `createdAt`, `askedAt`, `activeAt`, `pinned` | |

| An answer may have | |
|---|---|
| `under` | the id of the thread it stands under |
| `hidden`, `section` | |
| `color` | a line at the row's edge |
| `after` | markup below T3 Code's own row |
| `html` | markup instead of T3 Code's row. Click, menu, renaming and keyboard still work |

- Markup is cleaned: no scripts, links or addresses. **Escape titles**, they can hold `<`. Its styles come from a `.css` file with the name of the list file, and reach only your markup.
- `data-t3` marks where T3 Code draws its own things in your row. What you write inside stands there when it has nothing to draw:
  - `<b data-t3="title">…</b>`: the field for renaming, in your title's place, letters and height. Let the element take the free width. Without it the field lies over the row.
  - `data-t3="harness"`, `data-t3="device"`: the icons, with the name as tooltip.
  - `data-t3="time"`: how long ago something happened, in the reader's language. It goes on by itself.
- `data-toggle="closed:x"` on an element flips `view["closed:x"]` on a click. `controls` are menus above the list; the choice is `view[id]`. Both are kept.
- `t3.on`, `t3.call` and `t3.language` work here, too. For a `settings` page, save in `server.js` and `send` the result: the list follows at once. After new data, call `t3.refresh()`.
- One plugin arranges the list, the first by name.

## When something is wrong

A plugin with a mistake shows ⚠ in the sidebar; the message is in its tooltip, in `list` and in the log. T3 Code and the other plugins go on.

Every type is in [api/types.d.ts](../api/types.d.ts). Samples to copy from: [inbox](../plugins/inbox) (card, panel, number, line), [plan](../plugins/plan) (a page an agent edits while you comment), [families](../plugins/families) (thread list), [openbot](../plugins/openbot) (top of the sidebar, another program on the computer), [branches](../plugins/branches) (follows threads, runs a program, writes to agents after a press).

## Somebody else's plugin

`install <folder or git address>` shows what it asks for and where its files are, and installs nothing. After reading them, repeat it with the checksum it printed: that is a yes to exactly these files. Don't use `check` before you have read them, it runs the plugin. If one of them changes later, the plugin doesn't load. To change such a plugin, copy its folder to `own/`.
