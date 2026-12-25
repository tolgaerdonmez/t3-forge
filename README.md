# t3-forge

Mods for [T3 Code](https://github.com/pingdotgg/t3code). **Unofficial**: not affiliated with, endorsed by or supported by T3 Tools. Please report problems with it here, not there.

T3 Code has no plugins for its interface. This project builds T3 Code's own page with a few places added where mods can appear; T3 Code's app, its server and your threads stay as they are, and one menu item takes you back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/overview-dark.png">
  <img src="docs/pictures/overview-light.png" alt="T3 Code with mods: threads grouped in the sidebar, a question with buttons in the chat, a line above the writing box, and a plan in the side panel">
</picture>

## Try it

Paste this to your agent in T3 Code, on the computer with T3 Code's desktop app:

> Set up https://github.com/tolgaerdonmez/t3-forge for me: clone it to ~/.t3-forge/t3-forge and follow docs/for-agents.md in there.

It fetches the project, shows you what will run in the background, and builds the page. You are asked before anything starts. Then, in T3 Code:

1. Send any half-written message: the window reloads once.
2. **View → Use Custom Frontend…**, paste the folder it named, **Trust and Use**.

Afterwards get a mod the same way, or a new one:

> Install the mod "inbox" as docs/for-agents.md in ~/.t3-forge/t3-forge says.

> Make me a T3 Code mod that shows what I still have to review today. Read docs/for-agents.md in ~/.t3-forge/t3-forge first.

A mod somebody else wrote waits at the bottom of T3 Code's sidebar until **you** press Install; the question says who wrote it and what it may do. `node cli/main.ts status` says at any time what works and what to do next.

### By hand

Node 26, git, 5 GB of space and T3 Code's desktop app, open, on macOS or Linux.

```sh
git clone https://github.com/tolgaerdonmez/t3-forge.git ~/.t3-forge/t3-forge
cd ~/.t3-forge/t3-forge
node cli/main.ts new hello         # your first mod, in ~/.t3-forge/own/hello
node cli/main.ts service install   # shows what it sets up, asks, builds the page, starts the hub
```

The first time, the page takes some minutes. Then do the two clicks above, and "Hello" stands in the sidebar. Change a file in `~/.t3-forge/own/hello` and save: it is on screen. [docs/mods.md](docs/mods.md) is the guide, [mods/](mods) samples, [publishing.md](docs/publishing.md) how to share.

## What mods add

A card in a message (a question with buttons), a line above the writing box, a tab or window or page of its own (a plan you comment on while an agent edits it), an entry with a number, your agents as tiles above the threads, a drawing beside an answer, or the thread list grouped and filtered. Agents write and change mods while T3 Code is open: a save is on screen in a fraction of a second, and what you were typing stays.

A mod with [full access](docs/full-access.md) isn't held to these places: its script runs in T3 Code's own page and uses T3 Code's own parts and calls. It can start threads, add to menus and lists, or draw a part anew; nothing is kept from it. The ten places and their sizes are in [docs/mods.md](docs/mods.md#modjson).

## Good to know

- **Most mods' pages are shut in**: they get their own files, the hosts they name in `uses`, and the parts of T3 Code they ask for; state lives in `server.js`. They can't download files, use the microphone, start threads, add to `@` mentions or menus, or reach hosts they didn't name (no `http://`, other ports or frames); sending is text only, to an existing thread, right after a press. They may run WebAssembly since 0.2.0, so Shiki Markdown works.
- **A mod with full access can do everything you can do in T3 Code, and with it on this computer.** Install one only if you trust who wrote it.
- **A mod's server part is a program with all your rights.** The question in T3 Code waits for your press. Read the code first, or have it read.
- Your agent runs with your rights too. It is told the press is yours, and no command does it for you.
- An installed mod is locked: if one of its files changes, it no longer loads.
- The page is code with T3 Code's rights, built here from T3 Code's source and this repository.
- T3 Code's phone app can't load it; [your phone's browser can](docs/running.md#on-a-phone-in-its-browser). Two mods with a thread list can't be on together: the second asks first. An update of T3 Code can break an attach point: then the checks fail and the last good page stays.

More in [SECURITY.md](SECURITY.md).

## Where everything lives

| | |
|---|---|
| Your own mods | `~/.t3-forge/own/<name>/`, changed by you and your agents at any time |
| Mods of others | `~/.t3-forge/installed/<name>/`, locked; `installed.json` says where each came from |
| What mods wrote | `~/.t3-forge/data/<name>/`; it stays when you update, switch off or remove one |
| The page for T3 Code | `~/.t3-forge/page/`, made on your computer |
| This project and its downloads | `~/.t3-forge/t3-forge/` |
| T3 Code's own data | `~/.t3`, never touched |

## Updates and undo

`service install` keeps two programs running: the hub that hands mods to the page, and an hourly look that keeps the page in step with T3 Code (on nightlies it renews at most once a day) and looks once a day for new versions of this project and mods. A page is built, checked and put in place, and the last good page stays if it doesn't fit. `node cli/main.ts upgrade` brings a new version of this project and the old one comes back if it doesn't work. Mod updates wait in **Settings → Mods** with what differs and what more they may do until you press Update. Your own mods keep working; one with full access may need a small repair now and then, and only that one is off.

**Back:** **View → Restore Bundled Frontend** at any time; `node cli/main.ts service remove` stops the background programs. Your mods stay in `~/.t3-forge`, which holds everything this project writes, its downloads of about 4 GB included, except the two files `service install` shows you and `service remove` deletes; delete the folder and nothing is left. [docs/running.md](docs/running.md) has settings, Nix, updates and doing it by hand.

## Alternatives

- **[T3 Code Extensions](https://github.com/ZiHao256/t3code-extensions)** patches a copy of the official app into a second app (`~/Applications/T3 Code Extensions.app`, ad-hoc signed; one host release per T3 version). It adds Settings → Extensions with a GitHub-topic marketplace and tray/menubar and other extensions that run with full permissions.
- **[SwapUI](https://github.com/AlexDemzz/swapui)** and **[t3-extensions](https://github.com/decocereus/t3-extensions)** bring whole frontends, themes and layouts.
- **[T3 Code Enhancer](https://github.com/Barometer-2002/t3code-enhancer)** repacks the installed app with a theme, a tray icon, diffs in the chat and more.

T3 Code itself has an open pull request for plugins of its own, [#40222](https://github.com/pingdotgg/t3code/pull/40222).

## Taking part

[CONTRIBUTING.md](CONTRIBUTING.md) says what fits; what changed is in [CHANGELOG.md](CHANGELOG.md). [MIT](LICENSE) licensed; T3 Code is MIT by T3 Tools ([NOTICE.md](NOTICE.md)), and its name belongs to them and says only what this works with.
