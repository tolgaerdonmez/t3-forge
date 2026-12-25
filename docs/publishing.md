# Publish a mod

From an idea to something others install. [mods.md](mods.md) says how a mod is written.

1. **Start:** `node cli/main.ts new clock --with-workflow`. It is on your screen at once, and every save, too.
2. **Check:** `node cli/main.ts check clock`. Repair what it names and look at its pictures. Put data into `sample/data/`, so they show something.
3. **Say what it is**, in a `README.md` in its folder: what it is for, a picture, what an agent has to write for its card, and why it needs each entry in `uses`. Whoever installs it reads that list first. Ask for as little as you can; most of all, do without a `server.js` if the page can do it alone.
4. **Publish the folder** in any public git repository, at its top or in a folder, with a license. Several mods may share one. Don't publish `~/.t3-forge/data`, which is what your copy wrote.
5. **Be found:** give the repository the topic [`t3-forge-mod`](https://github.com/topics/t3-forge-mod). To have it checked every day with the newest version of this project, add its address to [public-mods.json](../public-mods.json) in a pull request: `{ "address": "https://github.com/you/clock" }`, with a `folder` if it isn't at the top.

Others then paste this to their agent:

> Install the T3 Code mod https://github.com/you/clock as docs/for-agents.md in ~/.t3-forge/t3-forge says.

## New versions

Raise `version` in `mod.json` and push. Once a day each installed copy looks at the address it came from. Its user finds the new version in **Settings → Mods**, sees which files differ and what more it may do, and presses Update. Nothing comes by itself.

- Copies follow the branch they came from. `install https://github.com/you/clock#stable` follows `stable`, so you can work on `main`.
- Asking for one more thing in `uses` costs every user a question of its own. Without that, one press brings all updates.
- Text people typed and data they made are still there. Read what an older version wrote.
- There is no way back but yours: to take a version back, publish the older files with a higher number.

## What stays, and what to write down

`"api": 1` is a promise: nothing your mod uses goes away or changes its meaning while it says 1. New things are only added. If something has to go one day, it goes on working for at least six months, and `check` tells you what to use instead. A 2 would come beside 1.

Do you use something that came later? Then say so, and somebody with an older copy reads "it needs t3-forge 0.2 or newer" instead of an odd mistake:

```json
{ "api": 1, "forge": ">=0.2" }
```

[CHANGELOG.md](../CHANGELOG.md) says what came when. T3 Code's own version is not your concern: this project follows it, and a mod never sees it. That is not so for a mod with [full access](full-access.md). It leans on T3 Code itself, and no promise of ours covers that part: one that imports T3 Code's own modules has to handle T3 Code's own updates ([when T3 Code changes](full-access.md#when-t3-code-changes) says how). In [public-mods.json](../public-mods.json) it is checked every day against T3 Code's newest nightly, so you hear of a change before most of your users do.

## The check on GitHub

`--with-workflow` adds `.github/workflows/check-mod.yml`, which runs `check` on every push. GitHub looks for it at the top of the repository only, so move it there if your mod is in a folder, and set `MOD` in it, like `mods/clock`. For a mod you have already, take [the template](../templates/workflow/check-mod.yml).
