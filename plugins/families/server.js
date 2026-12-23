// families.json in the data folder: { "<name>": { "lead": "<thread id>", "members": ["<thread id>"] } }
import fs from "node:fs";
import path from "node:path";

const isFamily = ([name, family]) => name !== "" && typeof family?.lead === "string" && Array.isArray(family.members) && family.members.every((id) => typeof id === "string");

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, watch }) => {
  const file = path.join(dataDir, "families.json");
  let last = {};
  watch(dataDir, () => {
    let problem = "";
    try {
      const all = Object.entries(JSON.parse(fs.readFileSync(file, "utf8"))), bad = all.filter((one) => !isFamily(one)).map(([name]) => `“${name}”`);
      last = Object.fromEntries(all.filter(isFamily));
      if (bad.length > 0) problem = `${bad.join(", ")} in families.json: a family needs a name, a "lead" and a list of "members".`;
      else if (all.length === 0) problem = "none";
    } catch (error) {
      // What was there stays until the file is whole again.
      if (error.code === "ENOENT") { last = {}; problem = "none"; } else problem = "families.json can't be read. Your agent can repair it.";
    }
    send("families", { families: last, problem });
  });
};
