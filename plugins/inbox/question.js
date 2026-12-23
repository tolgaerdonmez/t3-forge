/** One question with its options to pick. */
export function draw({ id, question, note = "", options, answer }) {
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
  if (note) { const text = document.createElement("small"); text.textContent = note; box.append(text); }
  box.append(choices);
  return box;
}
