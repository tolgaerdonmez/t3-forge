// Keeps an eye on OpenBot's agents and carries messages. Nothing here starts work by itself: say, again, reply and decide
// run only when the reader presses a button in chat.html.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connect, NOT_RUNNING, Refused, usualFolder } from "./openbot.js";

const KEEP = 200, ENDED = ["completed", "failed", "interrupted", "cancelled"];
const BUSY_MS = 1500, QUIET_MS = 4000;
/** OpenBot knows a message again by its id for 24 hours. */
const REPEAT_MS = 23 * 3_600_000;

// Whatever comes from OpenBot was written by agents. Only known fields of known kinds go on.
const list = (value) => (Array.isArray(value) ? value : []);
const text = (value, limit) => (typeof value === "string" ? value.slice(0, limit) : "");
const isId = (value) => typeof value === "string" && value !== "" && value.length <= 128;
const cleanName = (value) => text(value, 200).replace(/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, "").trim().slice(0, 60) || "Unnamed";
const cleanPending = (raw) => ({
  questions: list(raw?.prompts).filter((one) => isId(one?.requestId)).map((one) => ({
    id: one.requestId, elsewhere: one.requiresOpenBot === true || list(one.questions).length === 0,
    parts: list(one.questions).filter((part) => isId(part?.id)).map((part) => ({
      id: part.id, header: text(part.header, 200), question: text(part.question, 10_000), detail: text(part.detail, 10_000), several: part.multiSelect === true,
      options: Array.isArray(part.options) ? part.options.map((option) => ({ label: text(option?.label, 1000), description: text(option?.description, 2000) })) : null,
    })),
  })),
  // Everything OpenBot says about it, since the reader decides by it.
  permissions: list(raw?.approvals).filter((one) => isId(one?.requestId)).map(({ requestId, agentId: _a, threadId: _t, turnId: _u, ...rest }) => ({
    id: requestId, facts: Object.entries(rest).filter(([, value]) => value !== null && value !== undefined && value !== "").map(([name, value]) => ({ name: text(name, 60), value: typeof value === "string" ? value : JSON.stringify(value, null, 2) })),
  })),
  handovers: list(raw?.browserTakeovers).length,
});

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, status }) => {
  const file = path.join(dataDir, "chats.json");
  const readJson = (name, fallback) => { try { return { ...fallback, ...JSON.parse(fs.readFileSync(path.join(dataDir, name), "utf8")) }; } catch { return fallback; } };
  /** `agents`: as they were seen last. `chats`: what was written here, by agent. */
  const kept = { agents: [], shown: null, chats: {} };
  const DAMAGED = "chats.json can't be read, so your chats aren't shown and nothing is sent. Repair the file, or delete it to start anew.";
  /** While it is damaged nothing is written: that would lose what can still be repaired. */
  let damaged = false;
  function load() {
    damaged = false;
    try {
      const { agents, shown, chats } = JSON.parse(fs.readFileSync(file, "utf8")), isChat = (one) => Array.isArray(one) && one.every((message) => typeof message?.text === "string");
      if (typeof chats !== "object" || chats === null || !Object.values(chats).every(isChat)) throw new Error("no chats");
      Object.assign(kept, { agents: list(agents).filter((one) => isId(one?.id)), shown: isId(shown) ? shown : null, chats });
      // A message on its way when the hub stopped: nobody knows.
      for (const messages of Object.values(chats)) for (const message of messages) if (message.status === "sending") message.status = "unsure";
    } catch (error) { damaged = error.code !== "ENOENT"; }
  }
  load();
  const { folder } = readJson("settings.json", { folder: "" });
  const openbot = connect(folder ? path.resolve(dataDir, folder) : usualFolder());
  let problem = "", pending = new Map(), timer, running = null, again = false;
  const sent = new Map();

  const chat = (agent) => (Object.hasOwn(kept.chats, agent) ? kept.chats[agent] : []);
  const find = (agent, id) => { const message = chat(agent).find((one) => one.id === id); if (!message) throw new Error("There is no such message"); return message; };
  const known = (agent) => { if (!kept.agents.some((one) => one.id === agent)) throw new Error("There is no such agent"); return agent; };
  const isOpen = (message) => message.delivery && !ENDED.includes(message.status);

  function save() {
    if (damaged) return;
    // Whole or not at all: a half written file would lose every chat.
    fs.writeFileSync(`${file}.new`, JSON.stringify(kept), { mode: 0o600 });
    fs.renameSync(`${file}.new`, file);
  }
  const tell = (topic, value) => { const now = JSON.stringify(value); if (sent.get(topic) !== now) { sent.set(topic, now); send(topic, value); } };
  function show() {
    const agents = kept.agents.map(({ id, name }) => {
      const { questions = [], permissions = [], handovers = 0 } = pending.get(id) ?? {};
      return {
        id, name, questions, permissions, handovers, waits: questions.length + permissions.length + handovers,
        works: !problem && chat(id).some(isOpen), fresh: chat(id).filter((message) => ENDED.includes(message.status) && !message.seen).length,
      };
    });
    tell("state", { problem, shown: kept.shown, agents });
    for (const { id } of agents) tell(`chat:${id}`, chat(id));
    const waiting = agents.filter((agent) => agent.waits > 0);
    status({
      count: agents.reduce((sum, agent) => sum + agent.waits + agent.fresh, 0),
      ...(waiting.length === 0 ? {} : { line: waiting.length === 1 ? `${waiting[0].name} waits for your answer` : `${waiting.length} OpenBot agents wait for your answer`, action: "Show" }),
    });
  }

  async function look() {
    if (damaged) load();
    try {
      const agents = list(await openbot.agents()).filter((one) => isId(one?.id)).map(({ id, name }) => ({ id, name: cleanName(name) }));
      const next = new Map();
      await Promise.all(agents.map(async ({ id }) => {
        next.set(id, cleanPending(await openbot.pending(id)));
        for (const message of chat(id).filter(isOpen)) {
          const now = await openbot.delivery(id, message.delivery).catch((error) => { if (error.status === 404) return { status: "failed", error: "OpenBot no longer knows this message." }; throw error; });
          Object.assign(message, { status: text(now?.status, 20), turn: text(now?.turnId, 128), answer: text(now?.answer, 200_000), error: text(now?.error, 2000) }, ENDED.includes(now?.status) ? { ended: Date.now() } : {});
        }
      }));
      Object.assign(kept, { agents }); pending = next; problem = "";
    } catch (error) {
      pending = new Map();
      problem = error instanceof Refused ? (error.away ? NOT_RUNNING : error.message) : String(error);
      if (!(error instanceof Refused)) console.error(error);
    }
    if (damaged) problem = DAMAGED;
    if (JSON.stringify(kept) !== look.saved) { save(); look.saved = JSON.stringify(kept); }
    show();
  }
  /** One look at a time. Asked for during one, another follows. */
  function soon() {
    if (running) { again = true; return running; }
    clearTimeout(timer);
    running = (async () => { do { again = false; await look(); } while (again); })().finally(() => {
      running = null;
      timer = setTimeout(soon, !problem && kept.agents.some(({ id }) => chat(id).some(isOpen)) ? BUSY_MS : QUIET_MS);
    });
    return running;
  }

  async function deliver(agent, message) {
    Object.assign(message, { status: "sending", error: "" });
    save(); show();
    try {
      const receipt = await openbot.send(agent, message.text, message.id), delivery = list(receipt?.deliveries).find((one) => one?.recipientAgentId === agent);
      if (!isId(delivery?.id)) throw new Refused("OpenBot didn't queue the message.");
      Object.assign(message, { delivery: delivery.id, status: text(delivery.status, 20) || "queued" });
    } catch (error) { Object.assign(message, { status: error.away ? "unsure" : "refused", error: error.message }); }
    save(); void soon();
  }

  if (damaged) problem = DAMAGED;
  show();
  void soon();

  return {
    /** Which agent the panel shows; null for all of them. */
    show(agent) { kept.shown = agent === null ? null : known(agent); save(); show(); },
    /** The reader chose this one, here or among the tiles, and wants to write. */
    pick(agent) { kept.shown = known(agent); save(); show(); send("picked", { agent, at: Date.now() }); },
    seen(agent) {
      const fresh = chat(known(agent)).filter((message) => ENDED.includes(message.status) && !message.seen);
      if (fresh.length === 0) return;
      for (const message of fresh) message.seen = true;
      save(); show();
    },
    async say({ agent, text: words }) {
      if (damaged) throw new Error(DAMAGED);
      if (typeof words !== "string" || words.trim() === "") throw new Error("There is nothing to send");
      if (words.length > 100_000) throw new Error("OpenBot takes at most 100,000 characters");
      const message = { id: randomUUID(), text: words, at: Date.now() };
      kept.chats[known(agent)] = [...chat(agent), message].slice(-KEEP);
      await deliver(agent, message);
    },
    /** The same message once more. OpenBot knows its id, so it can't arrive twice. */
    async again({ agent, id }) {
      const message = find(agent, id);
      if (!["unsure", "refused"].includes(message.status)) throw new Error("This message has arrived");
      if (Date.now() - message.at > REPEAT_MS) throw new Error("It is too old to repeat safely. Look in OpenBot whether it arrived");
      await deliver(agent, message);
    },
    async reply({ agent, request, answers }) { await openbot.answer(known(agent), request, answers); await soon(); },
    async decide({ agent, request, decision }) {
      if (!["accept", "decline"].includes(decision)) throw new Error("Accept or decline");
      await openbot.decide(known(agent), request, decision);
      await soon();
    },
  };
};
