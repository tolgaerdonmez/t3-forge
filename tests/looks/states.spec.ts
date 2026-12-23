/** The sample plugins in T3 Code, used and not only opened: whatever can be pressed shows what T3 Code's own parts show. Branches has this in its own checks. */
import { expect, test } from "../support/desk.ts";
import { strange } from "../support/states.ts";

for (const scheme of ["light", "dark"] as const) test.describe(scheme, () => {
  test.use({ colorScheme: scheme, plugins: ["inbox", "plan"] });
  test(`the inbox in every state, ${scheme}`, async ({ t3, desk, page }) => {
    for (let i = 0; i < 8; i++) desk.data("inbox", `many-${i}.json`, { question: `Question ${i}, with so many words that they need a second line in the panel?`, options: ["Yes", "No, and this answer is a long one that has to wrap somewhere"], ...(i > 5 ? { answer: "Yes" } : {}) });
    await t3.entry("inbox").click();
    const panel = t3.frame("panel", "inbox");
    await expect(panel.getByText("Question 5")).toBeVisible();
    await panel.locator("summary").click();
    expect(await strange(page, panel)).toEqual([]);
  });
  test(`the plan in every state, ${scheme}`, async ({ t3, desk, page }) => {
    desk.data("plan", "plan.html", `<h2>Trip</h2>${Array.from({ length: 30 }, (_, i) => `<p id="p${i}">Day ${i}: by train along the coast, then on foot</p>`).join("")}`);
    await t3.entry("plan").click();
    const panel = t3.frame("panel", "plan");
    await panel.locator("#p2").click();
    expect(await strange(page, panel)).toEqual([]);
  });
});
