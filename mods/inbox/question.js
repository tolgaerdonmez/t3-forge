/** One question with its options to pick, or why its file shows none. */
export function draw({ id, question, note, options, answer, broken }) {
  if (broken) {
    const box = document.createElement("div"), text = document.createElement("p");
    box.className = "notice warning";
    box.innerHTML = `<i class="icon-triangle-alert"></i>`;
    text.textContent = `${id}.json can't be shown: ${broken}. Your agent can repair it.`;
    box.append(text);
    return box;
  }
  const box = document.createElement("section"), title = document.createElement("h3"), choices = document.createElement("div");
  box.className = "card";
  box.dataset.question = id;
  title.textContent = question;
  choices.className = "choices";
  for (const option of options) {
    const button = document.createElement("button"), text = document.createElement("span");
    button.className = "option";
    text.textContent = option;
    button.innerHTML = `<i class="radio"></i>`;
    button.append(text);
    button.setAttribute("aria-pressed", String(option === answer));
    button.onclick = () => t3.call("answer", { id, option });
    choices.append(button);
  }
  box.append(title);
  if (typeof note === "string" && note) { const text = document.createElement("small"); text.textContent = note; box.append(text); }
  box.append(choices);
  return box;
}
