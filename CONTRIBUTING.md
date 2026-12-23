# Taking part

Agents write most of the code here, and yours is welcome to. Let it read [AGENTS.md](AGENTS.md) first.

**Fits well**
- Repairs, above all when T3 Code changed at an attach point.
- Mistakes and gaps in the docs, and in the errors an agent has to understand.
- macOS and Linux differences, and a first try on Windows.

**Ask first, in an issue**
- A new place, or anything new in `api/`. Every place costs work with each version of T3 Code, so it needs a mod that can't do without.
- A mod for `mods/`. The ones here are samples to copy from, so there are few. Yours lives best in a repository of its own: `install` takes any address, and [publishing.md](docs/publishing.md) says how others find it.

**Doesn't fit**
- Changes of T3 Code itself. Those belong to [T3 Code](https://github.com/pingdotgg/t3code).
- T3 Code's name beyond saying what this works with, or a logo or picture of T3 Code or Minecraft.

## Before you send it

`node cli/main.ts self-check` runs everything; the first time it fetches T3 Code, a browser and Electron into `.cache/`, some GB. Say in the pull request how you know that it works, and add a picture for what one can see. A security problem goes to [private reporting](SECURITY.md#reporting) instead.

What you send is under this project's [MIT license](LICENSE).

## Versions

- People run `main`, so it always passes every check.
- The version in `package.json` goes up with each entry in [CHANGELOG.md](CHANGELOG.md): the last number for repairs and a new T3 Code, the middle one for something new or changed. An entry says "not released yet" in its heading until it is; once `main` has it without those words, GitHub runs every check and makes the release with its tag, `v0.2.0`.
- The mod API has its own number, `"api": 1` in `mod.json`. Within 1 things are only added; [what that promises](docs/publishing.md#what-stays-and-what-to-write-down).
