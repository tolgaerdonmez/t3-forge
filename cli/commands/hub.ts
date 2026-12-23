import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { startHub } from "../../hub/hub.ts";
import { Failed, tell } from "../run.ts";

export default async function hub(args: string[]) {
  const { values } = parseArgs({ args, options: { port: { type: "string" } } });
  const home = new Home(), running = await startHub(home, values.port === undefined ? {} : { port: Number(values.port) }).catch((error: NodeJS.ErrnoException) => {
    throw error.code === "EADDRINUSE" ? new Failed(`${error.message}. Is a hub running already? Otherwise name another "port" in ${home.root}/config.json`) : error;
  });
  tell(`hub on 127.0.0.1:${running.port}, plugins in ${home.own}`);
  const { web } = running;
  if (web) tell("error" in web ? `no page for browsers: ${web.error}` : `page for browsers on 127.0.0.1:${web.port}, for ${home.config().web!.address}`);
  const stop = () => void running.close().then(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
