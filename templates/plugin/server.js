// Runs on the user's computer with all of their rights. Leave this file out, and "server" out of plugin.json, if the plugin needs none.
import fs from "node:fs";
import path from "node:path";

export default ({ dataDir, send, status, watch }) => {
  const file = path.join(dataDir, "notes.json");
  const read = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return []; } };
  // Once now, and after every change in the folder: an agent may write the file, too.
  watch(dataDir, () => {
    send("notes", read());
    status({ count: read().length });
  });
  return {
    add(note) { fs.writeFileSync(file, JSON.stringify([...read(), String(note)])); },
  };
};
