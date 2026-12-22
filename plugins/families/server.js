// families.json in the data folder: { "<name>": { "lead": "<thread id>", "members": ["<thread id>"] } }
import fs from "node:fs";
import path from "node:path";

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, watch }) => {
  watch(dataDir, () => {
    try { send("families", JSON.parse(fs.readFileSync(path.join(dataDir, "families.json"), "utf8"))); } catch { send("families", {}); }
  });
};
