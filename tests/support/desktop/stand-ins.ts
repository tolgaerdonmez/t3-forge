/** In place of three of T3 Code's desktop services, which would bring the whole app with them. Only its watcher for the page's folder asks for them. */
import * as Context from "effect/Context";

export class DesktopAppSettings extends Context.Service<DesktopAppSettings, any>()("check/DesktopAppSettings") {}
export class DesktopWindow extends Context.Service<DesktopWindow, any>()("check/DesktopWindow") {}
export class ElectronDialog extends Context.Service<ElectronDialog, any>()("check/ElectronDialog") {}
