import { face, says } from "./face.js";
import { draw } from "./text.js";

const at = (id) => document.getElementById(id);
const make = (name, text = "", className = "") => { const made = document.createElement(name); made.textContent = text; if (className) made.className = className; return made; };
const warning = (text) => { const box = make("div", "", "notice warning"); box.append(make("i", "", "icon-triangle-alert"), make("p", text)); return box; };
const press = (text, work, className) => { const button = make("button", text, className); button.type = "button"; button.onclick = work; return button; };

let state = { problem: "", shown: null, agents: [] }, messages = [], threads = [], stop = null;
/** The agent whose chat is on screen, and one writing field per agent, so no text gets to another one. */
let open = null;
const fields = new Map();
const agent = () => state.agents.find((one) => one.id === open);

// ---- Agents

function drawAgents() {
  at("agents").classList.toggle("off", state.problem !== "");
  at("agents").replaceChildren(...(state.problem && !open ? [warning(state.problem)] : []), ...state.agents.map((one) => {
    const button = press("", () => void t3.call("pick", one.id), "row");
    button.ariaCurrent = String(one.id === open);
    button.append(face(one), make("span", one.name, "name"), make("small", state.problem ? "" : says(one)));
    return button;
  }));
}

const STEPS = [
  "Start OpenBot on this computer. Version 0.43 or newer is enough.",
  "Open an agent's settings there, choose Permissions, and turn on Local scripts. Do this for every agent you want to see here.",
  "It appears here by itself, within a few seconds.",
];
function drawStart() {
  const steps = document.createElement("ol");
  steps.append(...STEPS.map((step) => make("li", step)));
  at("start").replaceChildren(
    make("h1", "Connect OpenBot"), make("p", state.problem || "OpenBot is running, but no agent may be used from here yet."), steps,
    make("p", "With Local scripts on, every program that runs as you can write to this agent, answer its questions and give it permissions. This plugin does so only when you press a button."),
    make("small", "Unofficial. Not made or supported by OpenBot."),
  );
}

// ---- The chat

const HINT = "Only what you write here is shown. The whole chat is in OpenBot.";
const STATES = { sending: "Sending…", queued: "Waits its turn", starting: "Starting…", interrupted: "Stopped", cancelled: "Cancelled" };
function drawMessage(message, next) {
  const mine = make("div", "", "mine"), parts = [mine];
  mine.append(draw(message.text, threads));
  mine.title = new Date(message.at).toLocaleString();
  const say = (text, wrong = false) => { const line = make("small", text, wrong ? "state wrong" : "state"); parts.push(line); return line; };
  if (message.status === "unsure" || message.status === "refused") {
    const old = message.status === "unsure" && Date.now() - message.at > 23 * 3_600_000;
    const line = say(message.status === "refused" ? `Not sent. ${message.error}` : old ? "OpenBot didn't answer. Look there whether it arrived." : "OpenBot didn't answer. It may have arrived.", true);
    if (!old) line.append(press("Send again", (event) => { event.target.disabled = true; void t3.call("again", { agent: open, id: message.id }).catch((error) => { line.textContent = error.message; }); }, "tiny"));
  } else if (message.status === "failed") say(`Failed. ${message.error}`, true);
  else if (message.status === "running") { const line = make("div", "", "working"); line.append(make("i", "", "icon-loader-circle spin"), `${agent()?.name} is working`); parts.push(line); }
  else if (STATES[message.status]) say(STATES[message.status]);
  // Messages that waited together get one answer. It stands under the last of them.
  const shared = next && next.turn && next.turn === message.turn && next.answer === message.answer;
  if (message.answer && !shared) { const theirs = make("div", "", "theirs"); theirs.append(draw(message.answer, threads)); parts.push(theirs); }
  else if (message.status === "completed" && !shared) say("Finished without an answer");
  return parts;
}
function drawMessages() {
  const box = at("messages"), wasLow = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren(make("small", HINT), ...messages.flatMap((message, index) => drawMessage(message, messages[index + 1])));
  if (wasLow) box.scrollTop = box.scrollHeight;
}
/** What is on screen has been read. */
function look() {
  if (open && !document.hidden && document.body.className === "chat" && messages.some((message) => message.ended && !message.seen)) void t3.call("seen", open);
}

// ---- Questions and permissions

const needsApp = (text) => { const box = make("section", "", "card ask"); box.append(make("p", text)); return box; };
function drawQuestion(question) {
  if (question.elsewhere) return needsApp("A question that can only be answered in OpenBot itself.");
  const box = make("section", "", "card ask"), picked = new Map(question.parts.map((part) => [part.id, new Set()])), typed = new Map();
  const answers = () => Object.fromEntries(question.parts.map(({ id }) => [id, typed.has(id) ? [typed.get(id).value.trim()].filter(Boolean) : [...picked.get(id)]]));
  const failed = make("p", "", "wrong"), go = press("Answer", () => void act(box, failed, "reply", { request: question.id, answers: answers() }, `You answered: ${Object.values(answers()).flat().join(", ")}`), "primary small");
  const check = () => { go.disabled = Object.values(answers()).some((answer) => answer.length === 0); };
  for (const part of question.parts) {
    if (part.header) box.append(make("small", part.header));
    box.append(make("p", part.question));
    if (part.detail) box.append(make("p", part.detail));
    if (part.options) {
      const options = make("div", "", "options"), chosen = picked.get(part.id);
      options.append(...part.options.map(({ label, description }) => {
        const option = press("", () => {
          const was = chosen.has(label);
          if (!part.several) chosen.clear();
          if (was) chosen.delete(label); else chosen.add(label);
          for (const other of options.children) other.ariaPressed = String(chosen.has(other.dataset.label));
          check();
        }, "option"), text = make("span", label);
        option.dataset.label = label;
        option.ariaPressed = "false";
        if (description) text.append(make("small", description));
        option.append(make("i", "", part.several ? "check" : "radio"), text);
        return option;
      }));
      box.append(options);
    } else {
      const field = document.createElement("textarea");
      Object.assign(field, { rows: 2, ariaLabel: part.question, id: `answer-${question.id}-${part.id}`, oninput: check });
      typed.set(part.id, field);
      box.append(field);
    }
  }
  check();
  box.append(go, failed);
  return box;
}
const FACTS = { kind: "What", command: "Command", cwd: "Folder", reason: "Why", grantRoot: "Writes to", permissions: "Permissions" };
function drawPermission({ id, facts }) {
  const box = make("section", "", "card ask"), list = make("dl", "", "facts"), failed = make("p", "", "wrong"), row = make("div", "", "actions");
  for (const { name, value } of facts) { const fact = document.createElement("dd"); fact.append(make("pre", value)); list.append(make("dt", FACTS[name] ?? name), fact); }
  const what = facts.find(({ name }) => name === "command") ?? facts[0];
  const decide = (decision) => () => void act(box, failed, "decide", { request: id, decision }, `You ${decision === "accept" ? "allowed" : "declined"}${what ? `: ${what.value.slice(0, 200)}` : ""}`);
  row.append(press("Decline", decide("decline"), "small"), press("Allow", decide("accept"), "primary small"));
  box.append(make("p", `${agent()?.name} asks for your permission. It is given on this computer, with your rights.`), list, row, failed);
  return box;
}
/** What the reader said last to each agent: the card it was said on is gone by then. */
const said = new Map();
async function act(box, failed, name, input, words) {
  const buttons = [...box.querySelectorAll("button")].filter((button) => !button.disabled);
  for (const button of buttons) button.disabled = true;
  failed.textContent = "";
  const to = open;
  try { await t3.call(name, { agent: to, ...input }); said.set(to, words); drawAsks(); } catch (error) { failed.textContent = error.message; for (const button of buttons) button.disabled = false; }
}
let asked = "";
/** Only when they change, or a half made answer would be gone. */
function drawAsks() {
  const { questions = [], permissions = [], handovers = 0 } = (!state.problem && agent()) || {}, told = said.get(open), now = JSON.stringify([open, questions, permissions, handovers, told]);
  if (now === asked) return;
  asked = now;
  at("asks").replaceChildren(...(told ? [make("small", told, "told")] : []), ...questions.map(drawQuestion), ...permissions.map(drawPermission), ...(handovers > 0 ? [needsApp("The agent wants you to take over its browser. That works in OpenBot itself.")] : []));
}

// ---- Writing

/** Threads named with @ in a text: what stands there, and the link that is sent for it. */
const named = new Map();
/** Cuts a text at its mentions: [text, link or null] each. The longest name wins, and a name ends where its word ends. */
function cut(text) {
  const words = [...named].sort(([a], [b]) => b.length - a.length), parts = [];
  let from = 0;
  for (let sign = text.indexOf("@"); sign >= 0; sign = text.indexOf("@", sign + 1)) {
    const hit = sign < from ? undefined : words.find(([word]) => text.startsWith(word, sign) && !/^[\p{L}\p{N}_]/u.test(text.slice(sign + word.length)));
    if (!hit) continue;
    parts.push([text.slice(from, sign), null], hit);
    from = sign + hit[0].length;
  }
  return [...parts, [text.slice(from), null]];
}
const withLinks = (text) => cut(text).map(([word, link]) => link ?? word).join("");
let found = [], marked = 0, start = -1;
function drawThreads() {
  const list = at("threads");
  list.hidden = found.length === 0;
  list.replaceChildren(...found.map((thread, index) => {
    const row = document.createElement("li");
    Object.assign(row, { role: "option", id: `thread-${index}`, ariaSelected: String(index === marked), onmousedown: (event) => { event.preventDefault(); pick(thread); } });
    row.append(make("span", thread.title), make("small", thread.project ?? ""));
    return row;
  }));
  const field = fields.get(open);
  if (found.length > 0) field?.setAttribute("aria-activedescendant", `thread-${marked}`); else field?.removeAttribute("aria-activedescendant");
}
function suggest(field, fresh = false) {
  const before = field.value.slice(0, field.selectionStart), sign = before.lastIndexOf("@"), words = before.slice(sign + 1);
  start = sign >= 0 && (sign === 0 || /\s/.test(before[sign - 1])) && !words.includes("\n") && words.length <= 40 ? sign : -1;
  // Threads may have come since the last time. By the answer more may be typed, so it looks again.
  if (start >= 0 && words === "" && !fresh) t3.threads.list().then((all) => { threads = all; if (field === document.activeElement && field === fields.get(open)) suggest(field, true); }, () => {});
  found = start < 0 || named.has(`@${words.trimEnd()}`) ? [] : threads.filter((thread) => thread.title.toLowerCase().includes(words.toLowerCase())).slice(0, 6);
  marked = 0;
  drawThreads();
}
function pick(thread) {
  const field = fields.get(open), word = `@${thread.title.replace(/\s+/g, " ").trim()}`;
  // Two threads of one name: the second gets a number.
  let own = word;
  for (let count = 2; named.has(own) && named.get(own) !== thread.link; count++) own = `${word} (${count})`;
  named.set(own, thread.link);
  field.setRangeText(`${own} `, start, field.selectionStart, "end");
  found = [];
  drawThreads();
  drawWriting();
  field.focus();
}
function fieldFor(id) {
  if (fields.has(id)) return fields.get(id);
  const field = document.createElement("textarea");
  Object.assign(field, { id: `text-${id}`, rows: 2, placeholder: "Write a message. @ names a thread" });
  field.oninput = () => { drawWriting(); suggest(field); };
  field.onblur = () => { found = []; drawThreads(); };
  field.onkeydown = (event) => {
    if (event.isComposing) return;
    if (found.length > 0 && ["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); marked = (marked + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length; return drawThreads(); }
    if (found.length > 0 && ["Enter", "Tab"].includes(event.key)) { event.preventDefault(); return pick(found[marked]); }
    if (found.length > 0 && event.key === "Escape") { found = []; return drawThreads(); }
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); at("write").requestSubmit(); }
  };
  fields.set(id, field);
  return field;
}
/** The agent the reader chose just now. Its field gets the cursor, unless that would open a phone's keyboard. */
let picked = null;
function takeCursor() {
  if (!picked || picked.agent !== open || Date.now() - picked.at > 3000 || matchMedia("(pointer: coarse)").matches) return;
  picked = null;
  fields.get(open).focus();
}
let sending = false;
function drawWriting() {
  const text = fields.get(open)?.value ?? "", links = new Set(cut(text).filter(([, link]) => link).map(([word]) => word.slice(1)));
  at("send").disabled = sending || state.problem !== "" || text.trim() === "";
  at("linked").textContent = links.size > 0 ? `Links ${[...links].join(", ")}. The agent needs T3 Code's tools to read it.` : "";
}
at("write").onsubmit = async (event) => {
  event.preventDefault();
  const field = fields.get(open);
  if (at("send").disabled || !field) return;
  const text = field.value;
  sending = true; drawWriting();
  at("failed").hidden = true;
  try {
    await t3.call("say", { agent: open, text: withLinks(text) });
    if (field.value === text) { field.value = ""; field.dispatchEvent(new Event("input", { bubbles: true })); }
  } catch (error) { at("failed").hidden = false; at("failed").textContent = error.message; }
  sending = false; drawWriting();
};

// ---- All of it

function show() {
  const now = state.agents.some((one) => one.id === state.shown) ? state.shown : null;
  document.body.className = state.agents.length === 0 ? "start" : now ? "chat" : "all";
  at("start").hidden = state.agents.length > 0;
  if (state.agents.length === 0) drawStart();
  if (now !== open) {
    open = now; messages = []; found = [];
    stop?.();
    drawThreads();
    at("failed").hidden = true;
    at("field").replaceChildren(...(open ? [fieldFor(open)] : []));
    stop = open ? t3.on(`chat:${open}`, (value) => { messages = value; drawMessages(); look(); }) : null;
    if (open) { drawMessages(); at("messages").scrollTop = at("messages").scrollHeight; }
  }
  if (open) {
    at("who").replaceChildren(face(agent()), agent().name);
    at("problem").hidden = state.problem === "";
    at("problem").lastElementChild.textContent = state.problem;
  }
  drawAgents(); drawAsks(); drawWriting(); look(); takeCursor();
}
at("back").onclick = () => void t3.call("show", null);
document.addEventListener("visibilitychange", look);
t3.on("state", (value) => { state = value; show(); });
t3.on("picked", (value) => { picked = value; takeCursor(); });
t3.threads.list().then((all) => { threads = all; if (open) drawMessages(); }, () => {});
