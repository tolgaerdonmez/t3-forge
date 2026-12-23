import { many, message, quoted, sentences, summary } from "./words.js";

const $ = (id) => document.getElementById(id);
/** Everything from git and the threads goes in as text. */
function make(tag, more = {}, ...inside) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(more)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "class") element.className = value;
    else if (name === "style") for (const [one, given] of Object.entries(value)) element.style.setProperty(one, given);
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...inside.flat(Infinity).filter((one) => one !== null && one !== undefined && one !== false));
  return element;
}
/** `kind`: success, info or error, as T3 Code's notices have them. */
const say = (text, kind = "error") => {
  $("note").hidden = !text; $("note").className = `notice ${kind}`;
  $("note").replaceChildren(...(text ? [make("i", { class: { success: "icon-circle-check", error: "icon-circle-alert" }[kind] }), make("div", {}, text)] : []));
};

let projects = [], shown = null, view = null, problem = null, thread = undefined, stop = () => {}, folds = new Set(), finding = 0;
/** The color says what the words say. Work that goes well has none. */
const color = (row) => ({ collides: "var(--warning)", forgotten: "var(--destructive)", merged: "var(--success)" })[row.kind] ?? "var(--muted-foreground)";

function drawing(row) {
  const back = row.kind === "merged", svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [name, value] of Object.entries({ viewBox: "0 0 44 56", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": 2 })) svg.setAttribute(name, value);
  const add = (tag, facts) => { const shape = document.createElementNS(svg.namespaceURI, tag); for (const [name, value] of Object.entries(facts)) shape.setAttribute(name, value); svg.append(shape); };
  if (back) add("path", { d: "M9 0 C9 10 34 6 34 14" });
  add("path", { d: "M9 46 C9 34 34 38 34 24" });
  add("circle", { cx: 34, cy: 20, r: back ? 5 : 6, ...(back ? { fill: "var(--background)" } : { fill: "currentColor", stroke: "none" }) });
  return svg;
}

const open = (one) => t3.threads.open({ environmentId: one.environmentId, threadId: one.threadId }).catch((error) => say(error.message));
function details(row) {
  const facts = [];
  const fact = (name, ...value) => facts.push(make("dt", {}, name), make("dd", {}, value));
  const list = (names, all) => make("div", { class: "files" }, names.map((name) => make("code", {}, name)), all > names.length ? `and ${all - names.length} more` : null);
  for (const { title, files } of row.collisions) fact(`Collides with ${title} in`, list(files, files.length));
  if (row.withTrunk.length > 0) fact(`Collides with ${view.trunk} in`, list(row.withTrunk, row.withTrunk.length));
  if (row.threads.length > 0) fact(row.threads.length === 1 ? "Thread" : "Threads", row.threads.map((one) => make("div", {}, make("button", { class: "link", onclick: () => open(one) }, one.title))));
  if (row.branch) fact("Branch", make("code", {}, row.branch));
  if (row.folder) fact("Folder", make("code", {}, row.folder));
  if (row.names.length > 0) fact("Not committed", list(row.names, row.files));
  if (row.touched.length > 0) fact("Changed", list(row.touched, row.touched.length));
  return make("div", { class: "more card" },
    row.kind === "collides" ? make("p", {}, "Both changed the same lines. Whoever is merged second has to sort it out, so it is cheaper to agree now.") : null,
    row.partly ? make("p", {}, "Some files here couldn't be compared: they are too big, too many, or in the middle of a merge.") : null,
    make("dl", {}, facts));
}

function button(row, first) {
  const lead = row.threads[0];
  if (row.can === "delete") return make("button", { class: "act tiny", onclick: () => askDelete([row]) }, "Delete");
  if (first && row.threads.length + row.collisions.flatMap(({ with: key }) => find(key).threads).length > 0) return make("button", { class: "act tiny", onclick: () => askTell(row) }, "Tell agents");
  if (lead && lead.threadId === t3.thread?.threadId) return make("small", { class: "act" }, "This thread");
  return lead ? make("button", { class: "act tiny", "aria-label": `Open ${lead.title}`, onclick: () => open(lead) }, "Open") : null;
}
const find = (key) => view.rows.find((row) => row.key === key);

function item(row, at, rows) {
  const isOpen = folds.has(row.key), told = row.kind === "collides" && (row.withTrunk.length > 0 || row.collisions.some(({ with: key }) => rows.findIndex((one) => one.key === key) > at));
  return make("li", { class: "branch", "data-row": row.branch ?? row.title, "data-kind": row.kind, style: { "--own": color(row) } },
    drawing(row), row.linked ? make("div", { class: "link", "aria-hidden": "true" }, make("span", {}, make("i", { class: "icon-x" }))) : null,
    make("button", { class: "text", "aria-expanded": String(isOpen), "data-key": row.key, onclick: () => { if (!folds.delete(row.key)) folds.add(row.key); draw(); } },
      make("span", { class: "title" }, row.title), make("i", { class: "icon-chevron-right" }), sentences(row, view.trunk).map(([tone, text]) => make("span", { class: tone }, text))),
    button(row, told), isOpen ? details(row) : null);
}

const nothing = (title, text) => make("div", { class: "empty" }, make("i", { class: "icon-git-branch" }), make("h2", {}, title), make("p", {}, text));
function choose(id, label, options, value, pick, size) {
  if (options.length < 2) return document.createTextNode(options[0]?.[1] ?? "");
  return make("select", { id, class: `ghost ${size}`, "aria-label": label, onchange: (event) => pick(event.target.value) }, options.map(([key, text]) => make("option", { value: key, selected: key === value }, text)));
}

function draw() {
  const focused = document.activeElement?.dataset.key ?? document.activeElement?.id, tree = $("tree");
  $("project").replaceChildren(choose("projects", "Project", projects.map(({ id, name, count }) => [id, count > 0 && id !== shown ? `${name} (${count})` : name]), shown, (id) => { problem = null; show(id); }, "small"));
  $("again").hidden = shown === null;
  $("sum").replaceChildren();
  const wrong = problem ?? view?.problem;
  if (wrong) return tree.replaceChildren(nothing("No branches to show", `${wrong}.`));
  if (shown === null) return tree.replaceChildren(nothing("Every branch at a glance", "Open a thread of a project in git, and you see what isn't merged, what was forgotten and which two will collide."));
  if (view === null) return tree.replaceChildren(...["60%", "85%", "45%"].map((width) => make("div", { class: "skeleton", style: { width, "margin-top": ".75rem" } })), make("span", { class: "hidden-text" }, "Looking at the branches"));
  if (view.empty) return tree.replaceChildren(nothing("Nothing committed yet", "Branches appear here after the first commit."));

  const wanted = unfold && view.rows.find((row) => row.threads.some(({ threadId }) => threadId === unfold));
  if (wanted) { unfold = null; folds.add(wanted.key); }
  const parts = summary(view);
  $("sum").append(...parts.flatMap(([tone, words], at) => [at > 0 ? " · " : "", make("span", { class: tone }, words)]));
  const trunk = make("div", { class: "trunk" }, choose("trunk", "Compare with this branch", [["", `${view.trunk ?? "no branch"}`], ...view.choices.filter((name) => name !== view.trunk).map((name) => [name, name])], "", (name) => t3.call("trunk", { id: shown, name }).catch((error) => say(error.message)), "tiny"));
  const now = view.rows.filter(({ kind }) => !["merged", "unsure", "old"].includes(kind)), unsure = view.rows.filter(({ kind }) => kind === "unsure"), merged = view.rows.filter(({ kind }) => kind === "merged"), old = view.rows.filter(({ kind }) => kind === "old");
  const can = merged.filter((row) => row.can === "delete");
  const rows = [...now, ...unsure, ...merged];
  if (rows.length === 0) $("sum").append(old.length > 0 ? "" : `Everything is in ${view.trunk}.`);
  tree.replaceChildren(trunk,
    make("ul", {}, [...now, ...unsure].map(item)),
    ...(can.length > 1 ? [make("div", { class: "group" }, `Already in ${view.trunk}`, make("button", { class: "tiny", onclick: () => askDelete(can) }, `Delete all ${can.length}`))] : []),
    make("ul", {}, merged.map(item)),
    ...(rows.length === 0 ? [nothing("No work beside the main branch", "Start an agent on a branch of its own, and it appears here.")] : []),
    ...(old.length > 0 ? [oldOnes(old)] : []),
    ...(view.unknown > 0 ? [make("p", { class: "aside" }, `Git couldn't compare ${many(view.unknown, "pair")} of branches.`)] : []),
    ...(view.more > 0 ? [make("p", { class: "aside" }, `${view.more} branches that are even older aren't looked at.`)] : []));
  if (focused) (document.querySelector(`[data-key="${CSS.escape(focused)}"]`) ?? $(focused))?.focus({ preventScroll: true });
}
let oldOpen = false, unfold = null;
const oldOnes = (rows) => make("details", { open: oldOpen, ontoggle: (event) => { oldOpen = event.target.open; } }, make("summary", {}, `${many(rows.length, "old branch", "old branches")} nobody is working on`),
  make("ul", {}, rows.map((row) => make("li", {}, make("code", {}, row.branch), make("span", {}, many(row.days, "day"))))));

/** Closes with Escape and Cancel; what is drawn behind it goes on. */
function ask(...inside) {
  const box = $("ask");
  box.replaceChildren(...inside.flat(Infinity).filter(Boolean));
  if (!box.open) box.showModal();
}
const cancel = (word = "Cancel") => make("button", { type: "button", class: "ghost", onclick: () => $("ask").close() }, word);

function askTell(row) {
  const others = row.collisions.map(({ with: key }) => find(key)), all = [row, ...others].flatMap((one) => one.threads.filter(({ child, settled }) => !child && !settled).slice(0, 3));
  // Nobody at work there: the ones that were have the most to say.
  const threads = all.length > 0 ? all : [row, ...others].flatMap((one) => one.threads.slice(0, 1));
  const text = make("textarea", { id: "message", "aria-label": "Message", maxlength: 20000 });
  text.value = message(row, view.rows, view.trunk);
  text.setSelectionRange(0, 0);
  const ticks = threads.map((one) => [one, make("input", { type: "checkbox", checked: true })]), failed = make("p", { class: "bad", role: "alert" });
  const send = make("button", { type: "button", class: "primary" }, "Send");
  const ready = () => { send.disabled = text.value.trim() === "" || !ticks.some(([, tick]) => tick.checked); };
  text.addEventListener("input", ready); for (const [, tick] of ticks) tick.addEventListener("change", ready);
  const sent = [];
  send.addEventListener("click", async () => {
    send.disabled = true; failed.textContent = "";
    // At once: they belong to this one press.
    await Promise.all(ticks.filter(([, tick]) => tick.checked).map(async ([one, tick]) => {
      try { await t3.threads.send({ environmentId: one.environmentId, threadId: one.threadId }, text.value); sent.push(one.title); tick.checked = false; tick.disabled = true; }
      catch (error) { failed.textContent = `Not sent to ${one.title}: ${error.message}`; }
    }));
    if (failed.textContent) return ready();
    $("ask").close(); say(`Sent to ${sent.join(" and ")}.`, "success");
  });
  ask(make("h1", { id: "ask-title" }, "Tell the agents"), make("p", {}, "Change it as you like. A working agent reads it when it is done."), text,
    ticks.map(([one, tick]) => make("label", {}, tick, one.title)), failed, make("footer", {}, cancel(), send));
}

async function askDelete(rows) {
  ask(make("p", {}, "Looking at what would go…"), make("footer", {}, cancel()));
  let plans;
  try { plans = []; for (const row of rows) plans.push(...await t3.call("prepare", { id: shown, keys: [row.key] })); } catch (error) { return $("ask").open ? ask(make("p", { class: "bad" }, error.message), make("footer", {}, cancel("Close"))) : undefined; }
  if (!$("ask").open) return;
  const good = plans.filter((plan) => !plan.refused), bad = plans.filter((plan) => plan.refused), project = shown;
  const title = (plan) => rows.find(({ key }) => key === plan.key).title;
  const why = bad.map((plan) => make("p", {}, make("b", {}, title(plan)), ` stays. ${plan.refused}.`));
  if (good.length === 0) return ask(make("h1", { id: "ask-title" }, "Not deleted"), why, make("footer", {}, cancel("Close")));
  const yes = make("button", { type: "button", class: "primary danger" }, good.length === 1 ? "Delete" : `Delete ${good.length}`);
  yes.addEventListener("click", async () => {
    yes.disabled = true;
    const done = [], refused = [];
    for (const plan of good) {
      yes.textContent = `Deleting ${title(plan)}…`;
      try { for (const one of await t3.call("remove", { id: project, agreed: [plan] })) (one.refused ? refused : done).push({ ...one, title: title(plan) }); } catch (error) { refused.push({ title: title(plan), refused: error.message }); }
    }
    $("ask").close();
    const backs = done.filter(({ branch }) => branch).map(({ branch, tip }) => `git branch ${quoted(branch)} ${tip.slice(0, 12)}`);
    say([...refused.map((one) => make("p", { class: "bad" }, `${one.title} stays. ${one.refused}.`)), ...(done.length > 0 ? [`Deleted ${done.map(({ title }) => title).join(", ")}.`] : []), ...(backs.length > 0 ? [" To get the branch back: ", ...backs.flatMap((one) => [make("br"), make("code", {}, one)])] : [])], refused.length > 0 ? "error" : "success");
  });
  ask(make("h1", { id: "ask-title" }, good.length === 1 ? `Delete ${title(good[0])}?` : `Delete ${good.length} branches?`),
    make("p", {}, `Everything committed in ${good.length === 1 ? "it" : "them"} is in ${good[0].trunk} already. This goes from your computer, nothing from a server:`),
    good.map((plan) => {
      const threads = rows.find(({ key }) => key === plan.key).threads;
      return make("div", { class: "goes card" }, make("dl", {},
        plan.branch ? [make("dt", {}, "Branch"), make("dd", {}, make("code", {}, plan.shown))] : null,
        plan.folder ? [make("dt", {}, "Folder"), make("dd", {}, make("code", {}, plan.at), plan.gone ? " (gone already)" : "")] : null,
        plan.ignored.length > 0 ? [make("dt", {}, "In it"), make("dd", { class: "files" }, "Files git was told to ignore, which are nowhere else:", plan.ignored.map((name) => make("code", {}, name)))] : null,
        threads.length > 0 && plan.folder ? [make("dt", {}, "Stays"), make("dd", {}, `${threads.map(({ title }) => title).join(", ")}: the thread stays, without its folder.`)] : null));
    }), why, make("footer", {}, cancel(), yes));
}

function show(id) {
  if (id === shown && view) return draw();
  stop(); shown = id; view = null; say(""); folds = new Set();
  $("ask").close();
  if (id !== null) stop = t3.on(`project:${id}`, (next) => { if (shown === id) { view = next; draw(); } });
  draw();
}
async function look() {
  if (shown === null) return;
  $("again").firstElementChild.classList.add("spin");
  try { await t3.call("look", shown); } catch (error) { say(error.message); } finally { $("again").firstElementChild.classList.remove("spin"); }
}
$("again").addEventListener("click", look);
// Files somebody changed by hand are seen when the reader comes back to them.
addEventListener("focus", () => void look());

/** The open thread's project; without one, the first that needs a look. */
async function follow() {
  const mine = ++finding, now = t3.thread?.threadId ?? null;
  if (now === thread && (shown !== null || problem)) return;
  try {
    const found = now === null ? { id: null, problem: null } : await t3.call("find", now);
    if (mine !== finding) return;
    const any = shown ?? [...projects].sort((a, b) => b.count - a.count)[0]?.id ?? null;
    if (found.id !== null || found.problem || any !== null) thread = now;
    problem = found.problem;
    show(problem ? null : found.id ?? any);
  } catch (error) { problem = error.message; draw(); }
}
t3.on("projects", (next) => { projects = next; if (shown !== null && !next.some(({ id }) => id === shown)) { shown = null; thread = undefined; } void follow(); draw(); });
t3.onContext(() => { draw(); void follow(); });
// From the line above a writing box: the branch of that thread, with what it collides in.
t3.onOpen(({ thread: from }) => { if (from) unfold = from.threadId; draw(); });
draw();
