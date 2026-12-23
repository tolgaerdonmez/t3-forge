import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { isScript, SCRIPTS } from "../../shared/manifest.ts";
import type { Drawers } from "../../shared/protocol.ts";
import { answer, Failed, say } from "../run.ts";
import { askHub } from "../service/service.ts";

const OF = { list: "the thread list", beside: "beside answers" } as const;
/** Two plugins can't draw one list. This is the choice in T3 Code's filter button, for agents. */
export default async function draws(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { "t3-code": { type: "boolean" } } }), [place, name, ...more] = positionals, isAlone = values["t3-code"] === true;
  if ((place !== undefined && !isScript(place)) || more.length > 0 || (isAlone && (place === undefined || name !== undefined))) throw new Failed("draws [list | beside] [<name> | --t3-code]", "Without a name it says who draws now");
  const home = new Home(), ask = async (told?: object) => { const said = await askHub<Drawers>(home, "/draws", told); if (said === null || said === "another program") throw new Failed("The hub doesn't answer, and it keeps this choice", "node cli/main.ts status"); return said; };
  let now = await ask();
  if (place !== undefined && (isAlone || name !== undefined)) {
    const { could } = now[place];
    if (!isAlone && !could.includes(name!)) throw new Failed(`"${name}" has nothing for ${OF[place]}`, could.length > 0 ? `These have: ${could.join(", ")}` : "No plugin here has");
    now = await ask({ place, by: isAlone ? null : name });
  }
  for (const one of place === undefined ? SCRIPTS : [place]) {
    const { by, chosen, could } = now[one], others = could.filter((id) => id !== by);
    say(`${one.padEnd(7)} ${by ?? (one === "list" ? "T3 Code" : "nobody")}${by === null && chosen !== null ? `, because "${chosen}" was chosen and can't` : ""}${others.length > 0 ? `. Could, too: ${others.join(", ")}` : ""}`);
  }
  answer({ ok: true, ...now });
}
