/** One question with its options as buttons. */
export function draw({ id, question, note = "", options, answer }) {
  const box = document.createElement("section");
  box.dataset.question = id;
  const title = document.createElement("h3");
  title.textContent = question;
  const text = document.createElement("small");
  text.textContent = note;
  const buttons = document.createElement("div");
  for (const option of options) {
    const button = document.createElement("button");
    button.textContent = option;
    button.setAttribute("aria-pressed", String(option === answer));
    button.onclick = () => t3.call("answer", { id, option });
    buttons.append(button);
  }
  box.append(title, text, buttons);
  return box;
}
