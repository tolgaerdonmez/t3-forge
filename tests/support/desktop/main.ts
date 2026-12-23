/**
 * The desktop app as far as a page can tell: T3 Code's own address, content rules, header rules and bridge around our
 * page, in the Electron it ships. The rest of that app stays out: it would register itself as this computer's T3 Code.
 */
import fs from "node:fs";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { app, BrowserWindow, ipcMain } from "electron";
import * as Protocol from "t3-desktop/electron/ElectronProtocol.ts";
import * as Channels from "t3-desktop/ipc/channels.ts";
import { installMainWindowRemoteRequestHeaderPolicy } from "t3-desktop/window/RemoteRequestHeaders.ts";

const { page, preload, server, token } = JSON.parse(process.env.CHECK_DESKTOP!) as { page: string; preload: string; server: string; token: string };

// What the bridge asks the app. Everything else gets null: there is no app behind it.
const answers: Partial<Record<string, unknown>> = {
  [Channels.GET_LOCAL_ENVIRONMENT_BOOTSTRAPS_CHANNEL]: [{ id: "primary", label: "Local", runningDistro: null, httpBaseUrl: server, wsBaseUrl: server.replace("http", "ws") }],
  [Channels.GET_LOCAL_ENVIRONMENT_BEARER_TOKEN_CHANNEL]: token,
  [Channels.IS_CUSTOM_FRONTEND_CHANNEL]: true,
};
for (const channel of Object.values(Channels)) {
  ipcMain.handle(channel, (_event, asked) => {
    // An address for the system's browser goes nowhere, and the check hears of it.
    if (channel === Channels.OPEN_EXTERNAL_CHANNEL && process.env.CHECK_OPENED) fs.appendFileSync(process.env.CHECK_OPENED, `${String(asked)}\n`);
    return answers[channel] ?? null;
  });
  ipcMain.on(channel, (event) => { event.returnValue = answers[channel] ?? null; });
}

// No window comes to the front of whoever works on this computer.
app.dock?.hide();
app.on("window-all-closed", () => {});
Effect.runSync(Effect.scoped(Layer.build(Protocol.layerSchemePrivileges)));
void app.whenReady().then(async () => {
  Effect.runFork(Effect.scoped(Effect.gen(function* () {
    const protocol = yield* Protocol.ElectronProtocol;
    yield* protocol.registerDesktopProtocol({ scheme: Protocol.getDesktopScheme(false), clerkFrontendApiHostname: undefined, assetDirectory: page, custom: () => ({ assetDirectory: page }) });
    // As in its DesktopWindow.ts, whose own code can't be used without the whole app.
    const window = new BrowserWindow({ show: false, width: 1280, height: 860, useContentSize: true, webPreferences: { preload, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true } });
    window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => callback(permission !== "openExternal"));
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    installMainWindowRemoteRequestHeaderPolicy(window.webContents.session, { desktopOrigin: Protocol.getDesktopOrigin(false), mainWebContentsId: window.webContents.id, isDevelopment: false });
    // Playwright sees a window once it has a page.
    void window.loadURL("about:blank");
    yield* Effect.never;
  })).pipe(Effect.provide(Protocol.layer), Effect.provide(NodeServices.layer)));
});
