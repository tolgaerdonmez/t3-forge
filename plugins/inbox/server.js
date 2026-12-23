// One file per question in the data folder: { "question", "note", "options": [], "answer" }.
// An agent writes the file and reads the answer from it.
import fs from "node:fs";
import path from "node:path";

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, status, watch }) => {
  const fileOf = (id) => {
    if (!/^[\w-]+$/.test(id)) throw new Error("its name may hold only letters, digits, - and _");
    return path.join(dataDir, `${id}.json`);
  };
  const read = (id) => {
    const text = fs.readFileSync(fileOf(id), "utf8");
    let one;
    try { one = JSON.parse(text); } catch { throw new Error("it isn't whole JSON"); }
    if (typeof one?.question !== "string") throw new Error('it has no "question"');
    if (!Array.isArray(one.options) || one.options.length === 0 || one.options.some((option) => typeof option !== "string")) throw new Error('it has no "options", a list of texts');
    return { ...one, id };
  };
  /** Agents write these files, so one can be half written or wrong. It is named, and the others stay. */
  const all = () => fs.readdirSync(dataDir).filter((file) => file.endsWith(".json")).sort().map((file) => {
    const id = file.slice(0, -5);
    try { return read(id); } catch (error) { return { id, broken: error.code ? "it can't be opened" : error.message }; }
  });
  watch(dataDir, () => {
    const questions = all(), open = questions.filter((one) => !one.broken && !one.answer).length;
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
