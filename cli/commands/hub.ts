import path from "node:path";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { startHub } from "../../hub/hub.ts";
import { pageInfo } from "../install-page.ts";
import { freePort, howToMove } from "../ports.ts";
import { Failed, tell } from "../run.ts";
import { checkoutOf, pinned } from "../upstream.ts";

export default async function hub(args: string[]) {
  const { values } = parseArgs({ args, options: { port: { type: "string" } } });
  const home = new Home(), running = await startHub(home, { ...(values.port === undefined ? {} : { port: Number(values.port) }), t3: () => path.join(checkoutOf(pageInfo(home)?.commit ?? pinned().commit), "apps/web") }).catch(async (error: NodeJS.ErrnoException) => {
    throw error.code === "EADDRINUSE" ? new Failed(`${error.message}. Is a hub running already?`, `If not: ${howToMove(home, await freePort(home.config()), pageInfo(home) !== null, "repeat this")}`) : error;
  });
  tell(`hub on 127.0.0.1:${running.port}, mods in ${home.own}`);
  const { web } = running;
  if (web) tell("error" in web ? `no page for browsers: ${web.error}` : `page for browsers on 127.0.0.1:${web.port}, for ${home.config().web!.address}`);
  const stop = () => void running.close().then(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
