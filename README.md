# t3-plugins

**Unofficial.** A plugin loader for [T3 Code](https://github.com/pingdotgg/t3code), made by its users. It is not affiliated with, endorsed by or supported by T3 Tools. Please report problems with it here, not there.

The name is a nod to Forge, which brings mods to Minecraft. There is no connection to it, to Mojang or to Microsoft.

The released T3 Code has no plugins for its interface. This project builds T3 Code's own page with a few places added where plugins can appear. T3 Code's app, its server and your threads stay as they are, and one menu item takes you back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/overview-dark.png">
  <img src="docs/pictures/overview-light.png" alt="T3 Code with plugins: threads grouped in the sidebar, a question with buttons in the chat, a line above the writing box, and a plan in the side panel">
</picture>

<!-- A short film belongs here: an agent changes a plugin while T3 Code is open. docs/pictures/film.gif, under 5 MB. -->

| Place | For example |
|---|---|
| Card in a message | a question with buttons |
| Line above the writing box | "2 questions wait for you" |
| A tab in the right panel, a window in the middle, or a page of its own | a plan you comment on while an agent edits it |
| Entry in the sidebar, with a number | what is open |
| Top of the sidebar, above the threads | your agents as tiles |
| Beside the answer | a small drawing next to a thread's latest answer, like a figure that shows how it stands |
| The thread list | threads grouped under the one that leads them, with your own filters and order |

Agents write and change plugins while T3 Code is open: a save is on screen in a fraction of a second, and what you were typing stays.

## Let your agent do it

Paste this to your agent in T3 Code, on the computer with T3 Code's desktop app:

> Set up https://github.com/tolgaerdonmez/t3-plugins for me: clone it to ~/.t3-plugins/t3-plugins and follow docs/for-agents.md in there.

It fetches the project, shows you what will run in the background, builds the page, and tells you the one menu item to choose. You are asked before anything starts. Afterwards you get a plugin the same way, or a new one:

> Install the plugin "inbox" as docs/for-agents.md in ~/.t3-plugins/t3-plugins says.

> Make me a T3 Code plugin that shows what I still have to review today. Read docs/for-agents.md in ~/.t3-plugins/t3-plugins first.

A plugin somebody else wrote waits at the bottom of T3 Code's sidebar until **you** press Install. Your agent brings it and tells you what it may do.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/question-dark.png">
  <img src="docs/pictures/question-light.png" alt="The question in T3 Code: the plugin's name, where it comes from, what it may do, and the buttons Don't install, Later and Install">
</picture>

## By hand

You need Node 26, git, 5 GB of space, and T3 Code's desktop app, open, on macOS or Linux.

```sh
git clone https://github.com/tolgaerdonmez/t3-plugins.git ~/.t3-plugins/t3-plugins
cd ~/.t3-plugins/t3-plugins
node cli/main.ts new hello         # your first plugin, in ~/.t3-plugins/own/hello
node cli/main.ts service install   # shows what it sets up, asks, builds the page, starts the hub
```

The first time, the page takes some minutes. Then, in T3 Code:

1. Send any half-written message: the window reloads once.
2. **View → Use Custom Frontend…**, paste the folder that `service install` named at the end, **Trust and Use**.

"Hello" now stands in the sidebar; click it. Change a file in `~/.t3-plugins/own/hello` and save: it is on screen. [The guide](docs/plugins.md) has the rest, and [plugins/](plugins) more to look at.

`node cli/main.ts status` says at any time what works and what to do next.

**Back:** **View → Restore Bundled Frontend** at any time, and `node cli/main.ts service remove` stops what runs in the background. Your plugins stay in `~/.t3-plugins`. That folder holds everything this project writes, its downloads of about 4 GB included, but for the two files that `service install` shows you and `service remove` deletes. So when you delete it, too, nothing is left.

`service install` keeps two things going: the hub, which hands your plugins to the page, and an hourly look whether T3 Code got a new version that needs a new page. [docs/running.md](docs/running.md) tells how to do both by hand or with Nix, and what can be set.

## Before you trust a plugin

- A plugin's pages are shut in: they get their own files, the hosts they name, and the parts of T3 Code they ask for. That stops mistakes and simple tricks, not everything a hostile page could try.
- **A plugin's server part is a program with all your rights.** The question in T3 Code says so and waits for your press. Read the code first, or have it read.
- Your agent runs with your rights, too. It is told that the press is yours, and no command does it for you; nothing can force an agent to keep to that.
- An installed plugin is locked: if one of its files changes, it no longer loads.
- The page itself is code with T3 Code's rights. You build it here, from T3 Code's source and this repository.

More in [SECURITY.md](SECURITY.md).

## What it can't do

- T3 Code's phone app can't load it. [Your phone's browser can](docs/running.md#on-a-phone-in-its-browser).
- It doesn't change T3 Code's server, or the menus of the app.
- One plugin at a time arranges the thread list. A second one asks first, and one of them is off. While a plugin does it, T3 Code's own order can't be changed by dragging, only the plugin's, if it has one. While somebody edits that plugin, the list jumps for a moment.
- An update of T3 Code can break an attach point. Then the checks fail, the last good page stays, and a report says where to look.

## Alternatives

- **[T3 Code Extensions](https://github.com/ZiHao256/t3code-extensions)** has a lot that is missing here: a store inside T3 Code, Windows, tray icons and notifications, and extensions that work with T3 Code's own parts and data. It changes a copy of the app, each version of it for one release of T3 Code, and its extensions run with full permissions. Here the official app stays as it is, signed and with its own updates, a plugin's page is shut in, and T3 Code's nightlies are followed.
- **[SwapUI](https://github.com/AlexDemzz/swapui)** and **[t3-extensions](https://github.com/decocereus/t3-extensions)** bring whole frontends, themes and layouts. They can change far more of T3 Code's look than the places here allow.
- **[T3 Code Enhancer](https://github.com/Barometer-2002/t3code-enhancer)** repacks the installed app with a theme, a tray icon, diffs in the chat and more.

T3 Code itself has an open pull request for plugins of its own, [#40222](https://github.com/pingdotgg/t3code/pull/40222).

## Taking part

[CONTRIBUTING.md](CONTRIBUTING.md) says what fits. What changed is in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). T3 Code is MIT licensed by T3 Tools, see [NOTICE.md](NOTICE.md); its name belongs to them and is used here only to say what this works with.
