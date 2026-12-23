// An agent's Markdown as elements. Only text goes in, never markup; pictures and addresses are shown as text, so nothing is loaded.
const element = (name, ...inside) => { const made = document.createElement(name); made.append(...inside); return made; };
const plain = (label) => label.replace(/\\([!-/:-@[-`{-~])/g, "$1");

// Each part ends within its line, so a stray sign can't swallow the rest.
const INLINE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(!?)\[((?:\\[^\n]|[^\\[\]\n])*)\]\(<?([^\s()<>]+)>?\)|<(t3-thread:[^\s<>]+)>/g;
/** `threads`: T3 Code's own. A link to one of them opens it. */
function inline(text, threads) {
  const parts = [];
  let from = 0;
  for (const found of text.matchAll(INLINE)) {
    const [all, code, bold, picture, label, address, bare] = found;
    parts.push(text.slice(from, found.index));
    from = found.index + all.length;
    if (code !== undefined) parts.push(element("code", code));
    else if (bold !== undefined) parts.push(element("strong", bold));
    else {
      const to = address ?? bare, thread = threads.find((one) => one.link.endsWith(`(${to})`) || one.link.endsWith(`(<${to}>)`));
      if (to.startsWith("t3-thread:")) {
        const button = element("button", plain(label || thread?.title || "a thread"));
        button.className = "thread link";
        button.disabled = !thread;
        button.title = thread ? "Open this thread" : "This T3 Code doesn't have the thread";
        button.onclick = () => void t3.threads.open(thread);
        parts.push(button);
      } else {
        const where = element("small", ` (${to})`);
        where.className = "address";
        parts.push(picture ? `Picture: ${plain(label)}` : plain(label), where);
      }
    }
  }
  parts.push(text.slice(from));
  return parts;
}

export function draw(text, threads = []) {
  const box = document.createElement("div"), lines = text.split("\n");
  box.className = "text";
  let list = null, words = [];
  const end = () => { if (words.length > 0) box.append(element("p", ...inline(words.join("\n"), threads))); words = []; };
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at], fence = /^\s*(`{3,}|~{3,})/.exec(line)?.[1], item = /^\s*(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/.exec(line), title = /^#{1,6}\s+(.*)$/.exec(line);
    if (!item) list = null;
    if (fence) {
      end();
      const code = [];
      while (++at < lines.length && !lines[at].trim().startsWith(fence)) code.push(lines[at]);
      box.append(element("pre", code.join("\n")));
    } else if (item) {
      end();
      const kind = item[1] ? "ol" : "ul";
      if (list?.localName !== kind) { list = element(kind); if (item[1]) list.start = Number(item[1]); box.append(list); }
      list.append(element("li", ...inline(item[2], threads)));
    } else if (title) { end(); box.append(element("h3", ...inline(title[1], threads))); }
    else if (line.trim() === "") end();
    else words.push(line);
  }
  end();
  return box;
}
