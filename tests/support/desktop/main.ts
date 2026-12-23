/**
 * The desktop app as far as a page can tell: T3 Code's own address, content rules, header rules and bridge around our
 * page, in the Electron it ships. The rest of that app stays out: it would register itself as this computer's T3 Code.
 */
import fs from "node:fs";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { DesktopAppSettings, DesktopWindow, ElectronDialog } from "./stand-ins.ts";
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { DesktopCustomFrontend, layer as customFrontend } from "t3-desktop/app/DesktopCustomFrontend.ts";
import * as Protocol from "t3-desktop/electron/ElectronProtocol.ts";
import * as Channels from "t3-desktop/ipc/channels.ts";
import { installMainWindowRemoteRequestHeaderPolicy } from "t3-desktop/window/RemoteRequestHeaders.ts";

const { page, preload, server, token } = JSON.parse(process.env.CHECK_DESKTOP!) as { page: string; preload: string; server: string; token: string };

// What the bridge asks the app. Everything else gets null: there is no app behind it.
const answers: Partial<Record<string, unknown>> = {
  [Channels.GET_LOCAL_ENVIRONMENT_BOOTSTRAPS_CHANNEL]: [{ id: "primary", label: "Local", runningDistro: null, httpBaseUrl: server, wsBaseUrl: server.replace("http", "ws") }],
  [Channels.GET_LOCAL_ENVIRONMENT_BEARER_TOKEN_CHANNEL]: token,
  [Channels.IS_CUSTOM_FRONTEND_CHANNEL]: true,
  // A thread in a window of its own is one of T3 Code's experiments, off until somebody switches it on.
  [Channels.GET_CLIENT_SETTINGS_CHANNEL]: { threadPopoutWindowsEnabled: true },
};
/** Outside macOS T3 Code asks for the system's own menu, which no check can see. This one names the same things and can be pressed. */
interface Item { readonly id: string; readonly label?: string; readonly disabled?: boolean; readonly children?: readonly Item[] }
/** What leads to more entries stands before them, and a press on it does nothing. */
const flat = (items: readonly Item[]): Item[] => items.flatMap((item) => (item.children ? [{ ...item, disabled: true }, ...flat(item.children)] : [item]));
const menu = (event: IpcMainInvokeEvent, { items }: { items: readonly Item[] }) => event.sender.executeJavaScript(`new Promise((done) => {
  const menu = Object.assign(document.createElement("div"), { role: "menu" }), close = (id) => { menu.remove(); done(id); };
  menu.style = "position:fixed;inset:0 auto auto 0;z-index:9999";
  for (const { id, label, disabled } of ${JSON.stringify(flat(items))}) menu.append(Object.assign(document.createElement("div"), { role: "menuitem", textContent: label, ariaDisabled: disabled ? "true" : null, onclick: () => { if (!disabled) close(id); } }));
  document.body.append(menu);
  addEventListener("keydown", () => close(null), { once: true });
})`);
/** Threads T3 Code may show in a window of their own, by the name it gave them. */
const apart = new Set<string>();
const does: Partial<Record<string, (event: IpcMainInvokeEvent, input: any) => unknown>> = {
  [Channels.CONTEXT_MENU_CHANNEL]: menu,
  [Channels.REVEAL_WINDOW_CHANNEL]: (event) => event.sender.executeJavaScript("window.cameToFront = true"),
  [Channels.ALLOW_THREAD_POPOUT_CHANNEL]: (_event, name: string) => { apart.add(name); },
  // An address for the system's browser goes nowhere, and the check hears of it.
  [Channels.OPEN_EXTERNAL_CHANNEL]: (_event, address) => { if (process.env.CHECK_OPENED) fs.appendFileSync(process.env.CHECK_OPENED, `${String(address)}\n`); return answers[Channels.OPEN_EXTERNAL_CHANNEL] ?? null; },
};
for (const channel of Object.values(Channels)) {
  ipcMain.handle(channel, does[channel] ?? (() => answers[channel] ?? null));
  ipcMain.on(channel, (event) => { event.returnValue = answers[channel] ?? null; });
}

const standIns = Layer.mergeAll(
  NodeServices.layer,
  Layer.succeed(DesktopAppSettings, { get: Effect.succeed({ customFrontend: { directory: page } }), setCustomFrontend: () => Effect.void }),
  Layer.succeed(ElectronDialog, { showMessageBox: () => Effect.void }),
  Layer.succeed(DesktopWindow, { runMainContentsCommand: () => Effect.sync(() => BrowserWindow.getAllWindows()[0]?.webContents.reloadIgnoringCache()) }),
);

// No window comes to the front of whoever works on this computer.
app.dock?.hide();
app.on("window-all-closed", () => {});
Effect.runSync(Effect.scoped(Layer.build(Protocol.layerSchemePrivileges)));
void app.whenReady().then(async () => {
  Effect.runFork(Effect.scoped(Effect.gen(function* () {
    const protocol = yield* Protocol.ElectronProtocol;
    // It follows the folder as in the app: a new page there reloads the window.
    const frontend = yield* DesktopCustomFrontend;
    yield* frontend.start;
    yield* protocol.registerDesktopProtocol({ scheme: Protocol.getDesktopScheme(false), clerkFrontendApiHostname: undefined, assetDirectory: page, custom: frontend.current });
    // As in its DesktopWindow.ts, whose own code can't be used without the whole app. On Linux a hidden window loses clicks.
    const show = process.platform === "linux", window = new BrowserWindow({ show, width: 1280, height: 860, useContentSize: true, webPreferences: { preload, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true } });
    window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => callback(permission !== "openExternal"));
    window.webContents.setWindowOpenHandler(({ url, frameName }) => (url === "about:blank" && apart.delete(frameName) ? { action: "allow", overrideBrowserWindowOptions: { show, width: 760, height: 860 } } : { action: "deny" }));
    installMainWindowRemoteRequestHeaderPolicy(window.webContents.session, { desktopOrigin: Protocol.getDesktopOrigin(false), mainWebContentsId: window.webContents.id, isDevelopment: false });
    // Playwright sees a window once it has a page.
    void window.loadURL("about:blank");
    yield* Effect.never;
  })).pipe(Effect.provide(customFrontend.pipe(Layer.provideMerge(Protocol.layer), Layer.provide(standIns)))));
});
