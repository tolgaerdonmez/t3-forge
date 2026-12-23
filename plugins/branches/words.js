// Every sentence of the plugin, in plain words. A row comes from judge.js.
export const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
export const last = (file) => file.split("/").at(-1);
export const some = (files) => (files.length < 3 ? files.map(last).join(" and ") : `${last(files[0])} and ${files.length - 1} more files`);

/** What stands under a row's title: [tone, sentence]. */
export function sentences(row, trunk) {
  const said = [], also = [];
  const not = row.files > 0 ? `${many(row.files, "file")} not committed.` : "";
  if (row.kind === "merged") said.push(["plain", row.can === "delete" ? `Already in ${trunk}. Safe to delete.` : row.home ? `Already in ${trunk}. It is open in the project's own folder.` : `Already in ${trunk}. Its folder is locked.`]);
  else if (row.kind === "unsure") said.push(["plain", row.left ? `Not sure: it is gone on the server, so it was probably merged.` : `Not sure: it looks merged, but ${trunk} changed the same lines since.`]);
  else if (row.kind === "forgotten") said.push(["bad", `Forgotten: ${many(row.days, "day")} old, ${row.files > 0 ? `${many(row.files, "file")} never committed` : row.commits > 0 ? `${many(row.commits, "commit")} not in ${trunk}` : "nothing in it"}`]);
  else {
    if (row.partOf.length > 0) also.push(`Already in ${row.partOf[0]}, not in ${trunk} yet.`);
    else if (row.commits > 0) also.push(`${many(row.commits, "commit")}, not in ${trunk} yet.`);
    else if (row.files === 0) also.push("Nothing done here yet.");
    if (not) also.push(not);
    if (row.waits) also.push("Agent waits for you."); else if (row.busy) also.push("Agent is still working.");
    said.push(["plain", also.join(" ")]);
  }
  for (const { title, files } of row.collisions) said.push(["warn", `Will collide with ${title}${files.length > 0 ? `: ${some(files)}` : ""}`]);
  if (row.withTrunk.length > 0 && row.kind === "collides") said.push(["warn", `Will collide with ${trunk}: ${some(row.withTrunk)}`]);
  if (row.gone) said.push(["plain", "Its folder is gone."]);
  if (row.unread) said.push(["bad", `Its files can't be read: ${row.unread}`]);
  if (row.blocked) said.push(["plain", "A merge or rebase is unfinished there."]);
  return said;
}

/** The first line of the page: everything in one sentence. */
export function summary(view) {
  const merged = view.rows.filter(({ kind }) => kind === "merged").length;
  return [
    ...(view.pairs > 0 ? [["warn", `${many(view.pairs, "collision")} ahead`]] : []),
    ...(view.forgotten > 0 ? [["bad", `${view.forgotten} forgotten`]] : []),
    ...(merged > 0 ? [["", `${merged} already in ${view.trunk}`]] : []),
  ];
}

const files = (names) => names.map((name) => `- ${name}`).join("\n");
/** The text for the agents. The reader can change all of it. */
export function message(row, rows, trunk) {
  const name = (one) => `"${one.title}"${one.branch ? ` (branch ${one.branch})` : ""}${one.threads.length > 0 ? `, thread ${one.threads[0].link}` : ""}`;
  const parts = row.collisions.map(({ with: key, files: names }) => { const other = rows.find((one) => one.key === key); return `${name(row)} and ${name(other)} changed the same lines in:\n${files(names)}`; });
  if (row.withTrunk.length > 0) parts.push(`${name(row)} and ${trunk} changed the same lines in:\n${files(row.withTrunk)}`);
  return `Heads-up: these will collide when they are merged.\n\n${parts.join("\n\n")}\n\nPlease look at both sides and suggest who goes first and how the other one adapts. Don't merge or push because of this message.`;
}
/** For a shell, whatever the name holds. One with signs nobody sees gets another name. */
export const quoted = (text) => (/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u.test(text) ? "brought-back" : /^[\w./-]+$/.test(text) && !text.startsWith("-") ? text : `'${text.replaceAll("'", "'\\''")}'`);
