import path from "node:path";
import { connection, Home } from "../../hub/home.ts";
import type { PluginInfo } from "../../shared/protocol.ts";
import { Failed } from "../run.ts";

/** What the hub says about every plugin, mistakes included. */
export default async function list() {
  const home = new Home(), { hub, key } = connection(home);
  const ask = async <T>(route: string) => {
    const response = await fetch(`${hub}${route}`, { headers: { authorization: `Bearer ${key}` } }).catch(() => null);
    if (!response?.ok) throw new Failed(`The hub doesn't answer at ${hub}. Start it: hub`);
    return (await response.json()) as T;
  };
  const [plugins, folders] = await Promise.all([ask<PluginInfo[]>("/plugins"), ask<Record<string, { folder: string; installed: boolean }>>("/folders")]);
  if (plugins.length === 0) console.log(`No plugins yet. They belong into ${home.own}`);
  for (const plugin of plugins) {
    const at = folders[plugin.id];
    console.log(`${plugin.error ? "FAIL " : "ok   "} ${plugin.id}  ${plugin.version}${at?.installed ? "  installed" : ""}${at ? `\n      ${at.folder}` : ""}${plugin.error ? `\n      ${plugin.error}${at ? `\n      log: ${path.join(home.logs, `${plugin.id}.log`)}` : ""}` : ""}`);
  }
}
