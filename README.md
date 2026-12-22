# t3-plugins

**Unofficial.** A plugin host for [T3 Code](https://github.com/pingdotgg/t3code), made by its users. It is not affiliated with, endorsed by or supported by T3 Tools. Please report problems with it here, not there.

T3 Code has no plugins for its interface. This project builds T3 Code's own page with a few places added where plugins can appear. T3 Code's app, its server and your threads stay as they are, and one menu item takes you back.

| Place | For example |
|---|---|
| Card in a message | a question with buttons |
| Line above the writing box | "2 questions wait for you" |
| Side panel, or a page of its own | a plan you comment on while an agent edits it |
| Entry in the sidebar, with a number | what is open |
| Top of the sidebar, above the threads | your agents as tiles |
| The thread list | threads grouped under the one that leads them, with your own filters and order |

Agents write and change plugins while T3 Code is open: a save is on screen in a fraction of a second, and what you were typing stays.

## Try it

You need Node 26, git, and the T3 Code desktop app.

```sh
git clone https://github.com/tolgaerdonmez/t3-plugins.git && cd t3-plugins
node cli/main.ts update   # builds the page for the T3 Code you have, and checks it
node cli/main.ts hub      # hands your plugins to the page; keep it running
```

Then open **View → Use Custom Frontend…** in T3 Code and choose the folder `update` printed. The window reloads once; send unsent text first. **View → Restore Bundled Frontend** brings T3 Code's own page back at any time.

Plugins live in `~/.t3-plugins/own/`. Start one with `node cli/main.ts new my-plugin`, or tell your agent to read [the guide](docs/plugins.md). Samples are in [plugins/](plugins). To keep the hub running and follow T3 Code's updates by itself, see [docs/running.md](docs/running.md).

## Before you trust a plugin

- A plugin's pages are shut in: they get their own files, the hosts they name, and the parts of T3 Code they ask for. That stops mistakes and simple tricks, not everything a hostile page could try.
- **A plugin's server part is a program with all your rights.** `install` says so and waits for your yes. Read the code first, or have it read.
- An installed plugin is locked: if one of its files changes, it no longer loads.
- The page itself is code with T3 Code's rights. You build it here, from T3 Code's source and this repository.

More in [SECURITY.md](SECURITY.md).

## What it can't do

- T3 Code's phone app can't load it.
- It doesn't change T3 Code's server, or the menus of the app.
- One plugin arranges the thread list. While it does, threads can't be dragged, and rows it draws itself lack the hover card and the quick settle and snooze buttons.
- An update of T3 Code can break an attach point. Then the checks fail, the last good page stays, and a report says where to look.

## License

[MIT](LICENSE). T3 Code is MIT licensed by T3 Tools, see [NOTICE.md](NOTICE.md); its name belongs to them and is used here only to say what this works with.
