// plan.html in the data folder is the agent's; comments.json is the reader's. Neither writes the other's file.
import fs from "node:fs";
import path from "node:path";

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, status, watch }) => {
  const planFile = path.join(dataDir, "plan.html"), commentsFile = path.join(dataDir, "comments.json");
  const read = (file, fallback) => { try { return fs.readFileSync(file, "utf8"); } catch { return fallback; } };
  /** Null: damaged. An agent writes this file, too, when it is done with a comment. */
  const comments = () => { try { const all = JSON.parse(read(commentsFile, "[]")); return Array.isArray(all) ? all : null; } catch { return null; } };
  let last = [];
  watch(dataDir, () => {
    const all = comments();
    // What was there stays until the file is whole again.
    if (all) last = all.filter((comment) => typeof comment?.text === "string");
    send("plan", { html: read(planFile, "<p>No plan yet.</p>"), comments: last, problem: all ? "" : "comments.json can't be read. Your agent can repair it; until then no comment is saved." });
    status({ count: last.filter((comment) => !comment.done).length });
  });
  return {
    comment({ at, text }) {
      const all = comments();
      if (!all) throw new Error("Not saved: comments.json can't be read");
      const next = [...all, { at: String(at), text: String(text), when: new Date().toISOString() }];
      fs.writeFileSync(commentsFile, `${JSON.stringify(next, null, 2)}\n`);
    },
  };
};
