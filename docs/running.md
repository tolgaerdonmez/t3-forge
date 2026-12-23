# Keep it running

Two things have to happen by themselves: the hub runs while T3 Code does, and `update` runs after T3 Code got a new version.

```sh
node cli/main.ts service install   # shows the files it will write, asks, then starts both
node cli/main.ts service remove    # stops both and deletes those files, nothing else
node cli/main.ts status            # does everything run? If not, what to do
```

It uses launchd on macOS and systemd on Linux, for your user only and while you are logged in. Without a page it builds one first. Run `service install` again after you moved this project's folder or removed that Node. `status` says when one of these is due, and T3 Code's sidebar says "Mods are off" when the hub doesn't run. Both write into `~/.t3-forge/log/`.

The hourly look is quick when there is nothing to do, says nothing while T3 Code is closed, and never tries the same failure twice. A new page takes the old one's place only when it fits. The version this project was made for has passed every check already, so building it takes about a minute; for any other one the checks run here, too, and the first time they fetch a browser. It then reloads T3 Code's window once: agents go on, but a text you are typing at that moment may be lost.

On T3 Code's nightlies the page renews itself at most once in 24 hours. The last one goes on working until then; `status` says when it is time, and `node cli/main.ts update` does it at once.

When an update fails, the last good page stays and T3 Code's sidebar says "⚠ Mods need an update". Give your agent `~/.t3-forge/update-failed.md`.

## Newer versions of this project

```sh
node cli/main.ts upgrade   # is there a newer release, and what is new in it
node cli/main.ts upgrade 0.2.0   # brings that one: its code, a page made with it, the hub. If one doesn't work here, the old one is back, and upgrade-failed.md says why
```

Once a day the hourly look asks this project's address for a release. `status` and **Settings → Mods** then say so. When T3 Code got a version that nobody has tried with your copy, it asks at once, and doesn't start checks that a newer release has passed already.

`service install` also asks whether new releases may come by themselves (`--upgrades`, or `"upgrades": true` in the settings). They run new code of this project without another question, so without your yes they don't. One that didn't work here isn't tried again; the next one is.

Your own changes in the folder are never overwritten: `upgrade` then stops and says so. What you change while one is being tried stays, too: if the old one has to come back, your changes in files that the new one brought lie in `git stash`, all others where they were, and a commit of yours is left alone. A fork looks at its own address, and a folder without one, like a downloaded archive, looks nowhere.

## Newer versions of mods

```sh
node cli/main.ts outdated      # asks where each installed mod came from, and says what differs
node cli/main.ts update-mods   # the same, and puts the questions into T3 Code's sidebar
```

The hourly look does the first once a day, and what it finds waits quietly in **Settings → Mods**. A mod from a folder on this computer has no address to ask.

## By hand

```sh
node cli/main.ts update   # builds and checks the page for the T3 Code you have; again after each of its updates
node cli/main.ts hub      # in a terminal that stays open
```

This is also the way on Windows, where nobody has tried it yet.

## With Nix and home-manager, on macOS

```nix
{ pkgs, config, ... }:
let
  repository = "${config.home.homeDirectory}/path/to/t3-forge";
  run = command: [ "${pkgs.nodejs_26}/bin/node" "${repository}/cli/main.ts" command ];
  path = pkgs.lib.makeBinPath [ pkgs.nodejs_26 pkgs.pnpm pkgs.git ] + ":/usr/bin:/bin";
in {
  launchd.agents.t3-forge-hub = { enable = true; config = { ProgramArguments = run "hub"; RunAtLoad = true; KeepAlive = true; }; };
  launchd.agents.t3-forge-update = {
    enable = true;
    config = { ProgramArguments = run "update" ++ [ "--by-timer" ]; StartInterval = 3600; ProcessType = "Background"; EnvironmentVariables.PATH = path; };
  };
}
```

A server part finds only the programs on the hub's PATH; give the hub one, too, if your mods need more.

## On a phone, in its browser

T3 Code's own page works in a phone's browser when you give its server an address on a private network, for example with [Tailscale](https://tailscale.com/kb/1242/tailscale-serve). The page with mods needs a second address. T3 Code's phone app can't load it.

1. In `~/.t3-forge/config.json`, with your computer's own name and two free ports:

   ```json
   { "web": { "port": 4491, "address": "https://your-computer.your-tailnet.ts.net:3334" } }
   ```

2. Start the hub again. It says `page for browsers on 127.0.0.1:4491`, and listens there on your computer only.
3. Put the address in front of it, for your own devices: `tailscale serve --bg --https=3334 http://127.0.0.1:4491`. Never `tailscale funnel`, which opens it to everybody.
4. Open the address on the phone. Signed in to T3 Code under the same name already, you are here, too. Otherwise it asks for a pairing code, as T3 Code does.

A mod with a [`start`](mods.md#the-start-page-on-a-phone) is what the phone shows first.

The first address stays as it is, with T3 Code's own page. To take the second one away: `tailscale serve --https=3334 off`, and remove `web`. A new page is there after the phone loads it again.

Whoever isn't signed in gets T3 Code's sign-in and nothing of your mods; see [SECURITY.md](../SECURITY.md). A session that may only read gets T3 Code without mods. The address has to begin with `https://`, and the hub answers under exactly this one.

## Settings

`~/.t3-forge/config.json`, all optional. The hub reads it when it starts.

| | |
|---|---|
| `folders` | more folders with mods of your own, for example one in a git repository |
| `port` | the hub's, 4490. Run `update --again` after changing it |
| `t3` | where T3 Code answers, for example `"http://127.0.0.1:3773"`. Without it the desktop app is found by itself |
| `origins` | pages that may use the hub besides T3 Code's desktop window, none |
| `upgrades` | `true`: new releases of this project come by themselves, see above |
| `web` | the page for a browser, see above. Without it there is none |

`T3_FORGE_HOME` names another folder than `~/.t3-forge`.
