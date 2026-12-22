# Keep it running

Two things have to happen by themselves: the hub runs while T3 Code does, and `update` runs after T3 Code got a new version. `update` is quick when there is nothing to do, so a timer can call it every hour. It never tries the same failure twice.

When an update fails, the last good page stays and T3 Code's sidebar says "⚠ Plugins need an update". Give your agent `~/.t3-plugins/update-failed.md`.

A new page reloads T3 Code's window once. Agents go on; a text you are typing at that moment may be lost.

Use the full path of Node 26 and of this folder below.

## macOS

`~/Library/LaunchAgents/t3-plugins.hub.plist`, then `launchctl bootstrap gui/$(id -u) <that file>`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>t3-plugins.hub</string>
  <key>ProgramArguments</key><array><string>/path/to/node</string><string>/path/to/t3-plugins/cli/main.ts</string><string>hub</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
```

For the update, a second file with the label `t3-plugins.update`, `update` instead of `hub`, and instead of the last two keys:

```xml
  <key>StartInterval</key><integer>3600</integer>
  <key>ProcessType</key><string>Background</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/path/to/node/bin:/usr/bin:/bin</string></dict>
```

`update` needs git, and pnpm or npx, on that PATH.

## macOS with Nix and home-manager

```nix
{ pkgs, config, ... }:
let
  repository = "${config.home.homeDirectory}/path/to/t3-plugins";
  run = command: [ "${pkgs.nodejs_26}/bin/node" "${repository}/cli/main.ts" command ];
  path = pkgs.lib.makeBinPath [ pkgs.nodejs_26 pkgs.pnpm pkgs.git ] + ":/usr/bin:/bin";
in {
  launchd.agents.t3-plugins-hub = { enable = true; config = { ProgramArguments = run "hub"; RunAtLoad = true; KeepAlive = true; }; };
  launchd.agents.t3-plugins-update = {
    enable = true;
    config = { ProgramArguments = run "update"; StartInterval = 3600; ProcessType = "Background"; EnvironmentVariables.PATH = path; };
  };
}
```

A server part finds only the programs on the hub's PATH; give the hub one, too, if your plugins need more.

## Linux

`~/.config/systemd/user/t3-plugins-hub.service`, then `systemctl --user enable --now t3-plugins-hub`:

```ini
[Service]
ExecStart=/path/to/node /path/to/t3-plugins/cli/main.ts hub
Restart=always
[Install]
WantedBy=default.target
```

## Settings

`~/.t3-plugins/config.json`, all optional. The hub reads it when it starts.

| | |
|---|---|
| `folders` | more folders with plugins of your own, for example one in a git repository |
| `port` | the hub's, 4490. Run `update --again` after changing it |
| `t3` | where T3 Code answers, `http://127.0.0.1:3773` |
| `origins` | pages that may use the hub, `["t3code://app"]`: T3 Code's desktop window |

`T3_PLUGINS_HOME` names another folder than `~/.t3-plugins`.
