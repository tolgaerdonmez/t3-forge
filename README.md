# t3-forge

<img src="docs/pictures/banner.png" width="100%" alt="t3-forge, mods for T3 Code: tongs bring a red-hot question card to its empty place in the T3 Code window">

Paste this to your agent in T3 Code, on the computer with T3 Code's desktop app:

> Set up https://github.com/tolgaerdonmez/t3-forge for me: clone it to ~/.t3-forge/t3-forge and follow docs/for-agents.md in there.

**Unofficial.** A mod loader for [T3 Code](https://github.com/pingdotgg/t3code), made by its users. It is not affiliated with, endorsed by or supported by T3 Tools. Please report problems with it here, not there.

T3 Code has no plugins for its interface, so this project builds T3 Code's own page with a few places added where mods can appear and loads it with T3 Code's **custom frontend** (**View → Use Custom Frontend…**). T3 Code's app, its server and your threads stay as they are, and one menu item takes you back.

<img src="docs/pictures/superagents.png" width="100%" alt="The Superagents and optional Decisions mods from super-home in T3 Code: grouped superagent and worker threads, status figures, a decision card in the chat, and a line above the writing box">

The picture shows the [Superagents](https://github.com/tolgaerdonmez/super-home/tree/main/orchestrators/t3/mods/superagents) and optional [Decisions](https://github.com/tolgaerdonmez/super-home/tree/main/orchestrators/t3/mods/decisions) mods from [super-home](https://github.com/tolgaerdonmez/super-home). super-home is a complete open example: a plain-file workspace template that ships both t3-forge mods — source, places, settings, sample data, screenshots and tests — to install or copy from.

<!-- A short film belongs here: an agent changes a mod while T3 Code is open. docs/pictures/film.gif, under 5 MB. -->

| Place | For example |
|---|---|
| Card in a message | a question with buttons |
| Line above the writing box | "2 questions wait for you" |
| A tab in the right panel, a window in the middle, or a page of its own | a plan you comment on while an agent edits it |
| Entry in the sidebar, with a number | what is open |
| Top of the sidebar, above the threads | your agents as tiles |
| Beside the answer | a small drawing next to a thread's latest answer, like a figure that shows how it stands |
| The thread list | threads grouped under the one that leads them, with your own filters and order |

A mod with [full access](docs/full-access.md) isn't held to these places. It runs in T3 Code's own page and uses T3 Code's own parts and calls: it can start threads, add to its menus and lists, or draw a part anew. In return nothing is kept from it.

Agents write and change mods while T3 Code is open: a save is on screen in a fraction of a second, and what you were typing stays.

## Let your agent do it

It fetches the project, shows you what will run in the background, builds the page, and tells you the one menu item to choose. You are asked before anything starts. Afterwards you get a mod the same way, or a new one:

> Install the mod "inbox" as docs/for-agents.md in ~/.t3-forge/t3-forge says.

> Make me a T3 Code mod that shows what I still have to review today. Read docs/for-agents.md in ~/.t3-forge/t3-forge first.

A mod somebody else wrote waits at the bottom of T3 Code's sidebar until **you** press Install. Your agent brings it and tells you what it may do.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/question-dark.png">
  <img src="docs/pictures/question-light.png" alt="The question in T3 Code: the mod's name, where it comes from, what it may do, and the buttons Don't install, Later and Install">
</picture>

## By hand

You need Node 26, git, 5 GB of space, and T3 Code's desktop app, open, on macOS or Linux.

```sh
git clone https://github.com/tolgaerdonmez/t3-forge.git ~/.t3-forge/t3-forge
cd ~/.t3-forge/t3-forge
node cli/main.ts new hello         # your first mod, in ~/.t3-forge/own/hello
node cli/main.ts service install   # shows what it sets up, asks, builds the page, starts the hub
```

The first time, the page takes some minutes. Then, in T3 Code:

1. Send any half-written message: the window reloads once.
2. **View → Use Custom Frontend…**, paste the folder that `service install` named at the end, **Trust and Use**.

"Hello" now stands in the sidebar; click it. Change a file in `~/.t3-forge/own/hello` and save: it is on screen. [The guide](docs/mods.md) has the rest, [mods/](mods) more to look at, [super-home](https://github.com/tolgaerdonmez/super-home) is a complete example mod repository, and [publishing.md](docs/publishing.md) the way to others.

`node cli/main.ts status` says at any time what works and what to do next.

**Back:** **View → Restore Bundled Frontend** at any time, and `node cli/main.ts service remove` stops what runs in the background. Your mods stay in `~/.t3-forge`. That folder holds everything this project writes, its downloads of about 4 GB included, but for the two files that `service install` shows you and `service remove` deletes. So when you delete it, too, nothing is left.

`service install` keeps two things going: the hub, which hands your mods to the page, and an hourly look whether something [got a new version](#what-fits-what). [docs/running.md](docs/running.md) tells how to do both by hand or with Nix, and what can be set.

## Before you trust a mod

- Most mods' pages are shut in: they get their own files, the hosts they name, and the parts of T3 Code they ask for. That stops mistakes and simple tricks, not everything a hostile page could try.
- **A mod with full access can do everything you can do in T3 Code, and with it on this computer.** The question says so in its first line. Install one only if you trust who wrote it.
- **A mod's server part is a program with all your rights.** The question in T3 Code says so and waits for your press. Read the code first, or have it read.
- Your agent runs with your rights, too. It is told that the press is yours, and no command does it for you; nothing can force an agent to keep to that.
- An installed mod is locked: if one of its files changes, it no longer loads.
- The page itself is code with T3 Code's rights. You build it here, from T3 Code's source and this repository.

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

## What fits what

| When this gets a new version | then |
|---|---|
| T3 Code | Within an hour a page for it is built, checked and put in place. Doesn't it fit? The last good page stays, and a newer t3-forge is looked for. GitHub looks for releases of T3 Code every half hour and checks each one |
| t3-forge | It says so in **Settings → Mods**, and your agent brings it with one command. If it doesn't work on your computer, the old one is back. It comes by itself only if you said yes to that |
| A mod of somebody else's | Its new version waits in **Settings → Mods**, with what differs and what more it may do, until you press Update |
| Your own mods | go on working: what a mod uses [stays](docs/publishing.md#what-stays-and-what-to-write-down). One with full access uses T3 Code itself, so it may need a small repair now and then; it then says what is gone, and only that one is off |

## What it can't do

**T3 Code itself** — true for full-access mods too:

- T3 Code's phone app can't load it. [Your phone's browser can](docs/running.md#on-a-phone-in-its-browser).
- It doesn't change T3 Code's server, or the menus of the app. A mod with full access can ask the server what T3 Code itself asks, not change the server.
- One mod at a time arranges the thread list. A second one asks first, and one of them is off. While a mod does it, T3 Code's own order can't be changed by dragging, only the mod's, if it has one. While somebody edits that mod, the list jumps for a moment.
- An update of T3 Code can break an attach point. Then the checks fail and the last good page stays until there is a repair.

**What a normal mod's page can't do** — its pages run in a frame shut in, without T3 Code's origin, cookies or storage:

- It has no storage of its own — it keeps state in its `server.js` — but it may run WebAssembly in its frame since 0.2.0, so Shiki Markdown works.
- It can't save files with `<a download>` or use the microphone.
- Its page reaches only the hosts it names in `uses` as `network:<host>`, over `https://` and `wss://` on standard ports: no `http://`, other ports, local addresses or frames from elsewhere. (`server.js` is a program with your rights and has no such fence.)
- Sending to an agent is text only, to a thread that exists, right after you pressed something in the mod, once per press. It opens only `http://` and `https://` links, also only after a press.

**Where it can draw, and what it sees**:

- Only the [ten places](docs/mods.md#modjson) exist, in bounded sizes: `top` is 240 pixels high at most, `card` 2000, `line` half the window, `beside` a 43 × 34 drawing that can't be clicked. A mod can't add to `@` mentions or menus, or wrap T3 Code's own components.
- `t3.threads.list()` gets only the threads T3 Code's window has loaded, never archived ones. A normal mod can't start threads, search older settled threads or ask T3 Code's server directly, and T3 Code's back and forward buttons don't move inside its screens.

**What `"access": "full"` changes** (new in 0.2.0, [full access](docs/full-access.md)): such a mod runs inside T3 Code's own page instead of a frame. It lifts almost everything in the last two groups — server calls, threads, downloads, microphone, network, sizes and wrapping T3 Code's components — and it adds to T3 Code itself only by changing parts of the page. What it doesn't lift is the first group, and it gives up the fence: it runs with all your rights in T3 Code, and an update of T3 Code can break what it imports. There `t3.call` also asks T3 Code's server, not the mod's own `server.js`.

## Alternatives

- **[T3 Code Extensions](https://github.com/ZiHao256/t3code-extensions)** has a lot that is missing here: a store inside T3 Code, Windows, tray icons and notifications, and extensions that work with T3 Code's own parts and data. It changes a copy of the app, each version of it for one release of T3 Code, and its extensions run with full permissions. Here the official app stays as it is, signed and with its own updates, most mods are shut in, one that wants all of T3 Code has to say so, mods change while T3 Code is open, and T3 Code's nightlies are followed.
- **[SwapUI](https://github.com/AlexDemzz/swapui)** and **[t3-extensions](https://github.com/decocereus/t3-extensions)** bring whole frontends, themes and layouts. They can change T3 Code's look as a whole.
- **[T3 Code Enhancer](https://github.com/Barometer-2002/t3code-enhancer)** repacks the installed app with a theme, a tray icon, diffs in the chat and more.

T3 Code itself has an open pull request for plugins of its own, [#40222](https://github.com/pingdotgg/t3code/pull/40222).

## Taking part

[CONTRIBUTING.md](CONTRIBUTING.md) says what fits. What changed is in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). T3 Code is MIT licensed by T3 Tools, see [NOTICE.md](NOTICE.md); its name belongs to them and is used here only to say what this works with.
