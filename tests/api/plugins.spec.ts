/** The project's own plugins with data as agents write it: also half of it, wrong, or too much of it. */
import fs from "node:fs";
import path from "node:path";
import { QUESTION, PERMISSION, startStandIn, TEAM } from "../../plugins/openbot/sample/stand-in.js";
import type { Desk } from "../support/desk.ts";
import { expect, type Stand, test, thread } from "../support/stand.ts";

/** Data first: a plugin brings its sample data only where there is none. */
const bring = (desk: Desk, id: string, files: Record<string, unknown>) => { for (const [file, value] of Object.entries(files)) desk.data(id, file, value); desk.add(id); };
const show = async (stand: Stand, desk: Desk, id: string, file: string) => { await expect.poll(() => desk.plugin(id)).toBeTruthy(); await stand.show(id, file); return stand.frame; };
const errorOf = async (desk: Desk, id: string) => (await desk.plugin(id))?.error;
const raw = (desk: Desk, id: string, file: string) => path.join(desk.home, "data", id, file);

test.describe("inbox", () => {
  const ask = (question: string, more: object = {}) => ({ question, options: ["Yes", "No"], ...more });
  test("a bad file is named and hides no other question, and its repair brings it back", async ({ desk, stand }) => {
    bring(desk, "inbox", { "a.json": ask("First?"), "b.json": { question: "No options given" }, "c.json": ask("Last?"), "d.json": '{ "question": "Half' });
    const page = await show(stand, desk, "inbox", "inbox.html");
    await expect(page.getByRole("heading")).toHaveText(["First?", "Last?"]);
    await expect(page.getByText(/b\.json.*"options"/)).toBeVisible();
    await expect(page.getByText(/d\.json/)).toBeVisible();
    await expect.poll(async () => (await desk.plugin("inbox"))?.status).toMatchObject({ count: 2 });
    desk.data("inbox", "b.json", ask("No options given"));
    await expect(page.getByRole("heading")).toHaveText(["First?", "No options given", "Last?"]);
    await expect(page.getByText(/b\.json/)).toHaveCount(0);
    expect(await errorOf(desk, "inbox")).toBeUndefined();
  });
  test("answered questions fold away below the open ones", async ({ desk, stand }) => {
    bring(desk, "inbox", { "a.json": ask("Old?", { answer: "Yes" }), "b.json": ask("New?"), "c.json": ask("Newer?") });
    const page = await show(stand, desk, "inbox", "inbox.html"), fold = page.getByText("1 answered");
    await expect(page.getByRole("heading", { name: "New?", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Old?" })).toBeHidden();
    expect((await fold.boundingBox())!.y).toBeGreaterThan((await page.getByRole("heading", { name: "Newer?" }).boundingBox())!.y);
    await fold.click();
    await expect(page.getByRole("heading", { name: "Old?" })).toBeVisible();
    // An answer moves a question there, and what was unfolded stays so.
    await page.locator("[data-question=b]").getByRole("button", { name: "No" }).click();
    await expect(page.getByText("2 answered")).toBeVisible();
    await expect(page.locator("details [data-question=b] [aria-pressed=true]")).toBeVisible();
  });
});

test.describe("plan", () => {
  test("damaged comments are named, the plan stays, and nothing overwrites them", async ({ desk, stand }) => {
    bring(desk, "plan", { "plan.html": '<p id="b">Take the night train</p>', "comments.json": '[{ "at": "b", "text": "Half' });
    const page = await show(stand, desk, "plan", "plan.html");
    await expect(page.getByText("Take the night train")).toBeVisible();
    await expect(page.getByText(/comments\.json can't be read/)).toBeVisible();
    await page.getByLabel("Comment").fill("Too early");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/not saved/i)).toBeVisible();
    await expect(page.getByLabel("Comment")).toHaveValue("Too early");
    expect(fs.readFileSync(raw(desk, "plan", "comments.json"), "utf8")).toContain("Half");
    desk.data("plan", "comments.json", [{ at: "b", text: "Whole again" }, null, { at: "b" }]);
    await expect(page.getByText("Whole again")).toBeVisible();
    await expect(page.getByText(/can't be read/)).toHaveCount(0);
    expect(await errorOf(desk, "plan")).toBeUndefined();
    // Damaged while it is open: what was there stays.
    fs.writeFileSync(raw(desk, "plan", "comments.json"), "{");
    await expect(page.getByText(/comments\.json can't be read/)).toBeVisible();
    await expect(page.getByText("Whole again")).toBeVisible();
  });
  test("a part is called by its words, and the cursor goes into the field", async ({ desk, stand, page: window }) => {
    bring(desk, "plan", { "plan.html": '<p id="b">Take the <b>night</b> train</p>', "comments.json": [{ at: "b", text: "Why?" }, { at: "gone", text: "And this?" }] });
    const page = await show(stand, desk, "plan", "plan.html");
    await expect(page.getByRole("listitem")).toHaveText(["“Take the night train”: Why?", "gone: And this?"]);
    await page.locator("#b").click();
    await expect(page.getByText("About “Take the night train”")).toBeVisible();
    await window.keyboard.type("Is it late?");
    await expect(page.getByLabel("Comment")).toHaveValue("Is it late?");
  });
});

test.describe("families", () => {
  type Item = { id: string; html?: string; after?: string; under?: string };
  const last = async (stand: Stand) => ((await stand.heard()).findLast((one) => one.t3 === "list") as { value?: { items: Item[] } } | undefined)?.value?.items ?? [];
  const all = async (stand: Stand) => JSON.stringify(await last(stand));
  const THREADS = [thread("Lead"), thread("One"), thread("Two")];
  test("without a file it says in one sentence what to do", async ({ desk, stand }) => {
    bring(desk, "families", { "another-file.txt": "" });
    await expect.poll(() => desk.plugin("families")).toBeTruthy();
    await stand.list("families", "threads.js", THREADS);
    await expect.poll(async () => (await last(stand)).filter((item) => item.after).map((item) => item.after!.replace(/<[^>]*>/g, ""))).toEqual([expect.stringMatching(/^No families yet[^.]*Thread ID[^.]*\.$/)]);
    desk.data("families", "families.json", { A: { lead: "Lead", members: ["One"] } });
    await expect.poll(async () => (await last(stand)).some((item) => item.under === "e:Lead")).toBe(true);
    expect((await last(stand)).filter((item) => item.after)).toEqual([]);
  });
  test("one bad family is named and takes no other away, a damaged file leaves what was there", async ({ desk, stand }) => {
    bring(desk, "families", { "families.json": { Bad: { lead: "Two" }, "": null, A: { lead: "Lead", members: ["One"] } } });
    await expect.poll(() => desk.plugin("families")).toBeTruthy();
    await stand.list("families", "threads.js", THREADS);
    await expect.poll(() => all(stand)).toMatch(/"under":"e:Lead"/);
    expect(await all(stand)).toMatch(/“Bad”[^"]* in families\.json/);
    fs.writeFileSync(raw(desk, "families", "families.json"), "{ half");
    await expect.poll(() => all(stand)).toMatch(/families\.json can't be read/);
    expect(await all(stand)).toMatch(/"under":"e:Lead"/);
  });
  test("the lead keeps its own title", async ({ desk, stand }) => {
    bring(desk, "families", { "families.json": { Release: { lead: "Lead", members: ["One"] } } });
    await expect.poll(() => desk.plugin("families")).toBeTruthy();
    await stand.list("families", "threads.js", [thread("Lead", { title: "Plan the week" }), thread("One")]);
    await expect.poll(async () => (await last(stand)).find((item) => item.id === "e:Lead")?.html).toMatch(/data-t3="title">Plan the week<[\s\S]*Release/);
  });
});

test.describe("openbot", () => {
  const withAgents = async (desk: Desk, more: Record<string, object> = {}) => {
    bring(desk, "openbot", { "settings.json": { folder: "stand-in" } });
    return startStandIn(raw(desk, "openbot", "stand-in"), { agents: TEAM.map((agent: { name: string }) => ({ ...agent, ...more[agent.name] })) } as never);
  };
  test("damaged chats are named, never overwritten, and there again after the repair", async ({ desk, stand }) => {
    const openbot = await withAgents(desk), file = raw(desk, "openbot", "chats.json");
    try {
      const chats = { agents: [], shown: "agent-mira", chats: { "agent-mira": [{ id: "1", text: "Water the plants", at: Date.now(), status: "completed", answer: "Done.", seen: true }] } }, whole = JSON.stringify(chats);
      fs.writeFileSync(file, whole.slice(0, -9));
      const page = await show(stand, desk, "openbot", "chat.html");
      await expect(page.getByRole("button", { name: "Otto" })).toHaveCount(1);
      await expect(page.getByText(/chats\.json can't be read/).first()).toBeVisible();
      await page.getByRole("button", { name: "Otto" }).click();
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(fs.readFileSync(file, "utf8")).toBe(whole.slice(0, -9));
      fs.writeFileSync(file, whole);
      await expect(page.getByText("Water the plants")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText(/can't be read/).filter({ visible: true })).toHaveCount(0);
    } finally { await openbot.close(); }
  });
  test("choosing an agent puts the cursor into its field", async ({ desk, stand, page: window }) => {
    const openbot = await withAgents(desk);
    try {
      const page = await show(stand, desk, "openbot", "chat.html");
      await page.getByRole("button", { name: "Otto" }).click();
      await expect(page.getByRole("textbox")).toBeFocused();
      await window.keyboard.type("Hello");
      await expect(page.getByRole("textbox")).toHaveValue("Hello");
    } finally { await openbot.close(); }
  });
  test("what was answered and decided stays readable", async ({ desk, stand }) => {
    const openbot = await withAgents(desk, { Otto: { prompts: [QUESTION] }, Lumi: { approvals: [PERMISSION] } });
    try {
      const page = await show(stand, desk, "openbot", "chat.html");
      await page.getByRole("button", { name: "Otto" }).click();
      await page.getByRole("button", { name: "Monday" }).click();
      await page.getByRole("button", { name: "Answer", exact: true }).click();
      await expect(page.getByText("You answered: Monday")).toBeVisible();
      await page.getByRole("button", { name: "Lumi" }).click();
      await page.getByRole("button", { name: "Decline" }).click();
      await expect(page.getByText(`You declined: ${PERMISSION.command}`)).toBeVisible();
      await expect(page.getByText("You answered: Monday")).toHaveCount(0);
    } finally { await openbot.close(); }
  });
});
