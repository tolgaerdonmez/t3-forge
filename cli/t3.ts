/** The T3 Code that runs on this computer. Asked over its own address, which needs no sign-in for this and changes nothing. */
import type { Home } from "../hub/home.ts";

export interface RunningT3 {
  readonly address: string;
  readonly version: string;
  /** The desktop app's own. Any other one shows its window somewhere else, perhaps on another computer. */
  readonly isApp: boolean;
}
/** The desktop app takes the first free port from here on. */
const FIRST_PORT = 3773, PORTS = 8;

async function ask(address: string): Promise<RunningT3 | null> {
  const said = (await fetch(`${address}/.well-known/t3/environment`, { signal: AbortSignal.timeout(3000) }).then((response) => response.json()).catch(() => null)) as { serverVersion?: unknown; capabilities?: { serverSelfUpdate?: unknown } } | null;
  const version = said?.serverVersion;
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+[\w.-]*$/.test(version)) return null;
  return { address, version: `v${version}`, isApp: said?.capabilities?.serverSelfUpdate === "desktop-managed" };
}

export async function runningT3(home: Home): Promise<RunningT3 | null> {
  const { t3 } = home.config();
  if (t3 !== null) return ask(t3);
  const found = (await Promise.all(Array.from({ length: PORTS }, (_, index) => ask(`http://127.0.0.1:${FIRST_PORT + index}`)))).filter((one) => one !== null);
  return found.find(({ isApp }) => isApp) ?? found[0] ?? null;
}
