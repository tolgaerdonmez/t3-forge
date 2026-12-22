# Security

## What protects you

**The hub** listens on `127.0.0.1` only. It answers T3 Code's window and nobody else:

- Every request needs a key. It lies in your folder and in the built page, which T3 Code shows to its own window only; both are readable by you alone.
- Web pages are refused by their origin, and by the host name they called, so a domain that points at your computer gets nothing.
- A plugin's frame doesn't get the key. It gets a secret address that opens its own files and its own server part.

**A plugin's page** runs in a sandboxed frame without T3 Code's origin. It can't read T3 Code's window, storage or key, and loads only its own files and the hosts it names in `uses`. What it asks T3 Code for has to be in `uses`, too. The browser may give such frames a process of their own; where it doesn't, a page in an endless loop can freeze the window.

**A list plugin** runs in a worker and answers with data. Its markup is cleaned before it enters T3 Code's page, and gets 3 seconds.

**An installed plugin** is bound to a checksum over all its files. `install` shows its rights and files first, and the yes counts for exactly those files.

## What doesn't

- **A server part is an ordinary program with all your rights.** It could read the key, too. Nothing holds it back but your reading it first. Your own plugins may be changed by any agent that can write to your files.
- **The host is part of T3 Code's page** and can do what T3 Code can. So can whoever can write to `~/.t3-plugins/page/`, or to this repository before you build.
- A list plugin sees the names and states of all your threads. With a host in `uses`, a plugin can send there what it sees.
- A program on your computer that runs as you can read the key.

## Reporting

Please use GitHub's private vulnerability reporting on this repository, not an issue. Problems of T3 Code itself belong to [T3 Code](https://github.com/pingdotgg/t3code/blob/main/SECURITY.md).
