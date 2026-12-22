import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { startHub } from "../../hub/hub.ts";

export default async function hub(args: string[]) {
  const { values } = parseArgs({ args, options: { port: { type: "string" } } });
  const home = new Home(), running = await startHub(home, values.port === undefined ? {} : { port: Number(values.port) });
  console.log(`hub on 127.0.0.1:${running.port}, plugins in ${home.own}`);
  const stop = () => void running.close().then(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
