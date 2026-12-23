/** An agent's sign: its first letters on a color of its own. OpenBot's pictures belong to OpenBot. */
export function face({ id, name, waits, works, fresh }) {
  const sign = document.createElement("span"), hue = [...id].reduce((sum, char) => (sum * 137 + char.codePointAt(0)) % 360, 7);
  sign.className = "face";
  sign.ariaHidden = "true";
  sign.style.setProperty("--own", `hsl(${hue} 65% 50%)`);
  sign.textContent = [...name].slice(0, 2).join("");
  const mark = document.createElement("b");
  mark.className = waits > 0 ? "waits" : fresh > 0 ? "fresh" : works ? "works" : "";
  mark.textContent = waits > 0 ? "?" : fresh > 0 ? String(fresh) : "";
  if (mark.className) sign.append(mark);
  return sign;
}
export const says = ({ waits, works, fresh }) => (waits > 0 ? "waits for you" : fresh > 0 ? (fresh === 1 ? "new answer" : `${fresh} new answers`) : works ? "working" : "");
