// One file per question in the data folder: { "question", "note", "options": [], "answer" }.
// An agent writes the file and reads the answer from it.
import fs from "node:fs";
import path from "node:path";

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, status, watch }) => {
  const fileOf = (id) => {
    if (!/^[\w-]+$/.test(id)) throw new Error("No such question");
    return path.join(dataDir, `${id}.json`);
  };
  const read = (id) => ({ id, ...JSON.parse(fs.readFileSync(fileOf(id), "utf8")) });
  const all = () => fs.readdirSync(dataDir).filter((file) => file.endsWith(".json")).sort().flatMap((file) => {
    try { return [read(file.slice(0, -5))]; } catch { return []; } // half written; the next change brings it
  });
  watch(dataDir, () => {
    const questions = all(), open = questions.filter((one) => !one.answer).length;
    send("questions", questions);
    status({ count: open, line: open === 0 ? "" : open === 1 ? "1 question waits for you" : `${open} questions wait for you`, action: "Show" });
  });
  return {
    answer({ id, option }) {
      const { id: _id, ...question } = read(id);
      if (!question.options.includes(option)) throw new Error("No such option");
      fs.writeFileSync(fileOf(id), `${JSON.stringify({ ...question, answer: option }, null, 2)}\n`);
    },
  };
};
