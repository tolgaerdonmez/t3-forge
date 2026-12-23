// Draws a lead thread as a card with its members under it. T3 Code draws every other thread as always.
const COLORS = ["#7c5cff", "#0ea5a4", "#e0762f", "#d0488f"];
const CHEVRON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
const WORDS = { working: "working", "waiting-for-you": "waits for you", failed: "failed", idle: "" };
const esc = (text) => String(text).replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
const dot = (thread) => `<i class="dot ${thread.status}"></i>`;
let families = {};
let problem = "";
const HINT = "No families yet: give your agent the ids of the threads that belong together, each from its menu under Copy, Thread ID.";

function lead(name, thread, members, color, closed) {
  const count = (status) => members.filter((member) => member.status === status).length;
  const parts = [count("waiting-for-you") && `${count("waiting-for-you")} waiting for you`, count("working") && `${count("working")} working`].filter(Boolean);
  return `<div class="lead" style="--color: ${color}">
    <b>${esc(name[0].toUpperCase())}</b>
    <span><strong><em data-t3="title">${esc(thread.title)}</em>${dot(thread)}<small><i data-t3="time"></i><i data-t3="actions"></i></small></strong><small>${esc(name)} · ${parts.join(" · ") || `${members.length} threads`}</small></span>
    ${members.length > 0 ? `<button data-toggle="closed:${esc(name)}" aria-expanded="${!closed}" aria-label="Threads of ${esc(name)}">${CHEVRON}</button>` : ""}
  </div>`;
}
const member = (thread) => `<div class="member">${dot(thread)}<span data-t3="title">${esc(thread.title)}</span><small>${WORDS[thread.status] || `<b data-t3="time"></b>`}<b data-t3="actions"></b></small><u data-t3="harness"></u></div>`;

/** @type {import("../../api/types.d.ts").ListPlugin} */
export default {
  controls: [
    { id: "show", label: "Show", options: { all: "All threads", families: "Families", mine: "Waiting for me" } },
    { id: "sort", label: "Sort", marks: false, options: { t3: "T3's order", newest: "Newest first", name: "By name" } },
  ],
  list(threads, view) {
    const open = threads.filter((thread) => thread.section !== "settled" && thread.section !== "snoozed");
    const byId = new Map(open.map((thread) => [thread.threadId, thread]));
    const sorted = (list) =>
      view.sort === "newest" ? list.toSorted((a, b) => (b.askedAt ?? b.createdAt).localeCompare(a.askedAt ?? a.createdAt))
      : view.sort === "name" ? list.toSorted((a, b) => a.title.localeCompare(b.title))
      : list;
    const wanted = (thread) => view.show !== "mine" || thread.status === "waiting-for-you";
    const taken = new Set(), answer = [];
    for (const [index, [name, family]] of Object.entries(families).entries()) {
      const head = byId.get(family.lead), members = family.members.flatMap((id) => byId.get(id) ?? []);
      if (!head) continue;
      const closed = Boolean(view[`closed:${name}`]);
      for (const thread of [head, ...members]) taken.add(thread.id);
      answer.push({ id: head.id, section: "active", hidden: !wanted(head) && !members.some(wanted), html: lead(name, head, members, COLORS[index % COLORS.length], closed) });
      // A folded thread that waits for the user stays in sight.
      for (const thread of sorted(members)) answer.push({ id: thread.id, under: head.id, hidden: !wanted(thread) || (closed && thread.status !== "waiting-for-you"), html: member(thread) });
    }
    for (const thread of sorted(open.filter((one) => !taken.has(one.id)))) answer.push({ id: thread.id, hidden: view.show === "families" || !wanted(thread) });
    // Under the first row, where it is seen.
    const first = problem && answer.find((item) => !item.hidden);
    if (first) first.after = `<p class="hint">${esc(problem === "none" ? HINT : problem)}</p>`;
    return answer;
  },
};
t3.on("families", (value) => { ({ families, problem } = value); t3.refresh(); });
