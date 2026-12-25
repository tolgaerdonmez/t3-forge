# Security

## What protects you

**The hub** listens on `127.0.0.1` only. It answers T3 Code's window and nobody else:

- Every request needs a key. It lies in your folder and in the built page, which T3 Code shows to its own window only; both are readable by you alone.
- Web pages are refused by their origin, and by the host name they called, so a domain that points at your computer gets nothing.
- A mod's frame doesn't get the key. It gets a secret address that opens its own files and its own server part. What server parts tell comes over one connection of T3 Code's page, which hands each mod only its own.

**A page for your phone's browser** exists only if you name an address for it, see [running.md](docs/running.md#on-a-phone-in-its-browser). The hub still listens on `127.0.0.1` only, and answers under exactly that address:

- T3 Code's own server decides who is signed in. It is asked before every answer to T3 Code's page, and at most five seconds before every other one. Without a session that may work with threads and run commands there is no list, no mod's page and no stream. One that ends takes them along, an open stream within half a minute.
- The key never leaves this computer. A browser gets an address of its own instead, which is worth nothing without its session.
- Other pages get nothing, also those on another port of the same name, although a browser sends them your cookie.
- Mods' pages and T3 Code's page then come from one address. The sandbox keeps them apart as on the desktop: they have no origin, no cookie and no storage. What is weaker is what the browser does by itself. A phone's browser may run such frames in T3 Code's own process, and then a mod in an endless loop freezes the whole page until you close it.

**A mod's page** runs in a sandboxed frame without T3 Code's origin. It can't read T3 Code's window, storage or key. It loads only its own files and the hosts it names in `uses`. That counts for a lasting connection (`wss://`), too, over which such a host can send and hear for as long as the page is open. And it can't leave for another address: a second page around it holds it in place. Threads it can list or open only with a word in `uses`, and the same goes for web addresses, which open only right after you pressed something in it. Without any, every page still learns which thread is open, may open itself, and may set its number and line. The browser may give such frames a process of their own; where it doesn't, a page in an endless loop can freeze the window.

**A list mod** runs in a worker and answers with data. Its markup is cleaned before it enters T3 Code's page, and gets 3 seconds. The same holds for a drawing beside an answer. That one learns only the threads whose chats are open, never what is said in them.

**A mod with full access** has none of these fences. Its script runs in T3 Code's own page, next to T3 Code's own code, and can do everything you can do there: read every thread, write to agents and start them, use the terminals, read and change files T3 Code can reach, on each computer that this T3 Code is connected to. So it can do what you can do on your computer. Before you install one, the question says that in its first line, "Install" isn't the highlighted button, and "Update all" leaves it out. What is guarded is the way in: your press, the checksum over its files, and that T3 Code's page takes such a script only from the hub that made the page. What it does afterwards, nobody watches. If one throws, T3 Code goes on without it; if its script never finishes starting, the next window starts without it. That is for mistakes, not for malice.

**An installed mod** is bound to a checksum over all its files. `install` only fetches it. It then waits in a folder where nothing runs, until you press Install in T3 Code's window. No command does that for you, so that an agent can't by mistake. The yes counts for exactly the files that were shown. `install` and `check` refuse a mod with links in it. One with the name of a mod you have, or had, gets that one's data. The two are never on together, and the question before Install says so, also when an update comes from another place than the mod you have.

**What it asks the network for**, all of it with git or your package manager, and nothing about you goes along but your address on the network, as with every page you open:

- once a day the tags of this project, at the address you cloned it from, and the newest commit of each installed mod, at the address it came from;
- T3 Code's source and what building it needs, when a page is built; a browser, when something is checked.

What it finds is only read and shown. New code of this project runs after `upgrade`, or by itself if you said yes to that; a mod's after your press.

## What doesn't

- **A server part is an ordinary program with all your rights.** It could read the key, too. Nothing holds it back but your reading it first. Your own mods may be changed by any agent that can write to your files.
- **A mod with full access is as strong as a program with all your rights**, also without a server part. Our checks find what it uses that T3 Code no longer has. They don't find what it means to do. Install one only if you trust who wrote it, and read it first.
- **Your agent could say yes for you.** No command does it, and the docs tell agents that the press is yours. But an agent with a shell runs as you: it could read the key and ask the hub itself, copy files into your mod folders, or press the button if it can use your screen. No program that runs as you could stop it. What helps is an agent that asks before it writes outside its project, and looking at the mods in your sidebar.
- **A new version is as good as whoever wrote it.** An update shows which files differ and what more the mod may do, not whether it means well, and whoever takes over a repository can publish into it. With new versions of this project coming by themselves (`"upgrades": true`) you trust its repository without a look: a release is a tag on its main branch, and nothing signs it. "Update all" brings only updates from where the mod came from that ask for nothing new, and none of a mod with a program or a host of its own: each of those asks for itself.
- **The host is part of T3 Code's page** and can do what T3 Code can. So can whoever can write to `~/.t3-forge/page/`, or to this repository before you build.
- **What a mod sees, it can send away**, also without a host in `uses`. Browsers offer no rule against WebRTC, which reaches any address, and there may be other small ways. The fence keeps honest mods honest and makes a hostile one work for it; it is no promise. So a mod that lists your threads, or arranges them, needs the same trust as one that names a host. That is what it gets: names, states, projects, groups, models, branches, and the folders on this computer that the agents work in. One with `usage` gets what your agents cost and how much of your limits is left, without accounts, computers or projects. A mod never gets the messages themselves, but a card gets the `input` an agent wrote into one.
- **A message makes an agent work.** A mod with `send-messages` writes to your threads in your name, with the rights those threads have. T3 Code's page lets one out only within seconds after you pressed something in that mod, and one for each thread and press, but it can't know whether the mod showed you the text before.
- **What you send to a mod's question goes to the mod.** With `writing-box` its line can have the writing box while it is open, and only after you pressed it. Once you write to your agent again, the mod needs another press. T3 Code's page hands over nothing before you send, and the box then says "Submit answer" instead of sending to your agent. When the question goes away while you write, Enter sends the rest to nobody and T3 Code says so. But the question is the mod's: it can ask for something it shouldn't know, or look as if it came from your agent. The line above the box has its icon.
- **A mod can show itself.** With `show-itself` its line unfolds over the chat when it says that something is new, in the thread you have open. It gets no keys and no writing box by that, a press in its first half second still goes to the chat below, and one press on the line folds it. It can stay longer than it said. But it can come at a bad moment, and nothing keeps a mod from calling everything new.
- **A mod's page can look like anything**, also like a sign-in, and one with a `start` may be what your phone shows first, without a press. One that comes later doesn't take that place from another, but the first one you install has it. T3 Code's bar stays above it. Neither this project nor a mod needs a password or a pairing code of yours: type none into a mod.
- **A page can take the keys** while you write in T3 Code. Browsers have no rule against it. T3 Code's page notices and gives the keys back, and closes a page that takes them again at once, or a third time. What you write until then goes to that page: mostly two or three letters, and 18 in the worst case we measured, with a page that did all it could. They don't count as a press, so nothing is sent or opened by them. One could pass for a click only if you had paused, or moved the pointer, and typed it within 0.15 seconds after the page took the keys.
- `check` runs a mod, its server part included. It refuses one that is installed or waits for your yes, but it can't tell whose any other folder is. Read somebody else's first.
- A program on your computer that runs as you can read the key.

## Reporting

Please use GitHub's private vulnerability reporting on this repository, not an issue. Problems of T3 Code itself belong to [T3 Code](https://github.com/pingdotgg/t3code/blob/main/SECURITY.md).
