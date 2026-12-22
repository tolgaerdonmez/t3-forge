// plan.html in the data folder is the agent's; comments.json is the reader's. Neither writes the other's file.
import fs from "node:fs";
import path from "node:path";

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, status, watch }) => {
  const planFile = path.join(dataDir, "plan.html"), commentsFile = path.join(dataDir, "comments.json");
  const read = (file, fallback) => { try { return fs.readFileSync(file, "utf8"); } catch { return fallback; } };
  const comments = () => JSON.parse(read(commentsFile, "[]"));
  watch(dataDir, () => {
    send("plan", { html: read(planFile, "<p>No plan yet.</p>"), comments: comments() });
    status({ count: comments().filter((comment) => !comment.done).length });
  });
  return {
    comment({ at, text }) {
      const next = [...comments(), { at: String(at), text: String(text), when: new Date().toISOString() }];
      fs.writeFileSync(commentsFile, `${JSON.stringify(next, null, 2)}\n`);
    },
  };
};
