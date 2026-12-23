# Branches

When several agents work on one project, each has a branch of its own. This plugin shows them all beside your chat, and tells you **before anybody merges** which two will collide.

![A thread says its branch will collide; the panel shows where; a message goes to both agents](pictures/branches.gif)

| You see | It means |
|---|---|
| **Will collide with Checkout: settings.tsx** | Both changed the same lines. Whoever is merged second has to sort it out |
| **4 commits, not in main yet** | Work that exists only in this branch |
| **Forgotten: 9 days old, 3 files never committed** | Nobody touched it for a week, and it isn't in main |
| **Already in main. Safe to delete** | Everything in it arrived, also by a squash or a rebase |
| **Not sure** | It looks merged, but git can't prove it. The plugin won't delete it |

![Two branches will collide in settings.tsx, one was forgotten, one can go](pictures/panel.png)

The number in the sidebar counts collisions and forgotten branches, over all projects you have open threads in. A thread whose branch will collide says so above its writing box; the others stay quiet. Press a row for its files, folder and threads.

## Two buttons

- **Tell agents** writes a message to the threads of both branches. You read and change it first, and choose who gets it. An agent that is working reads it when it is done.
- **Delete** takes away a branch and its worktree, after showing you exactly what goes, down to the files git ignores. It is there only when everything is in main. It refuses when something isn't committed, an agent is working there, or it is the project's own folder, and it checks all of that again when you press. Afterwards it gives you the command that brings the branch back.

Nothing else is ever changed. The plugin never fetches, pushes, merges, checks out or stashes. It tries merges on paper, in a folder of its own.

![The question before anything is deleted](pictures/delete.png)

## Set up

You need git 2.40 or newer (tried with 2.40, 2.54 and 2.56). There is nothing to configure: open a thread of a project that is in git. If your work goes into another branch than main, choose it at the top of the line.

## Good to know

- Files that aren't committed yet count, too. Files git doesn't know yet are compared only up to 5 MB each and 2000 per worktree; a row says so when something was left out.
- "Collide" means that git couldn't merge the two by itself. Two changes that git merges fine can still break each other.
- It doesn't fetch. What was merged on a server shows after you or an agent fetched it.
- Forgotten and very old branches aren't tested against each other: they collide with almost everything. Old ones without a worktree or an open thread are folded away at the end.
- It knows only agents that run in T3 Code on this computer. One in a terminal isn't seen, so look before you delete its branch.
- It looks when an agent or git did something, not by the clock. Files you change by hand show when you click into the plugin, or press the round arrow.
- An invented project with 50 branches, 15 worktrees and 8000 files took 9 seconds for the first look and 2 for the next ones, on a laptop busy with other work. After an agent did something, only its folder is asked again. The next look waits five times as long as the last one took, unless you ask for one.

## What it may do

It reads your threads' names, states and folders, opens threads, sends the messages you press **Send** on, and runs `git` on your projects with your rights. It talks to nothing on the network and keeps one file: which branch you chose to compare with.

## Try it on an invented project

```sh
node plugins/branches/sample/make.js /tmp/try   # a small shop with four branches
```

Add `/tmp/try/shop` to T3 Code as a project and start a thread in it.
