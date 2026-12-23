/**
 * The pictures of the Branches plugin and its short film, from T3 Code's own server and an invented project.
 * node tests/pictures/branches.ts <folder>; the film's frames and their list for ffmpeg go to <folder>/film.
 */
import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { prepareBrowser } from "../../cli/checks.ts";
import { requireNode } from "../../cli/run.ts";
import { openShop } from "../support/shop.ts";

requireNode();
process.env.PLAYWRIGHT_BROWSERS_PATH = await prepareBrowser();
const out = path.resolve(process.argv[2] ?? ".cache/pictures"), film = path.join(out, "film"), only = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const shop = await openShop({ answer: "The dark theme is ready on its own branch.\n\n- It follows the system.\n- The settings have a choice for it, in `settings.tsx`.\n\nNothing is merged yet." });
const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)), SOON = { timeout: 25_000 };
try {
  if (only !== "film")
    for (const [name, options] of [["dark", { dark: true }], ["light", { dark: false }], ["phone", { dark: true, phone: true, width: 390, height: 844 }], ["narrow", { dark: false, width: 960, height: 760 }]] as const) {
      const { page, t3, show } = await shop.open(options), phone = name === "phone";
      const shot = async (what: string) => { await rest(350); await page.screenshot({ path: path.join(out, `${what}-${name}.png`) }); };
      await show("dark-mode");
      await page.locator("[data-plugin-line=branches]").waitFor(SOON);
      await shot("line");
      if (phone) { await page.getByRole("button", { name: "Toggle main sidebar" }).tap(); await t3.entry("branches").tap(); } else await t3.entry("branches").click();
      const frame = t3.frame(phone ? "page" : "panel", "branches");
      await frame.locator("[data-row=old-search][data-kind=forgotten]").waitFor(SOON);
      await shot("panel");
      await frame.locator("[data-row=dark-mode] .text").click(); await shot("details"); await frame.locator("[data-row=dark-mode] .text").click();
      await frame.getByRole("button", { name: "Tell agents" }).click(); await shot("tell"); await frame.getByRole("button", { name: "Cancel" }).click();
      await frame.getByRole("button", { name: "Delete", exact: true }).click(); await frame.getByText("notes.local").waitFor(SOON); await shot("delete"); await frame.getByRole("button", { name: "Cancel" }).click();
      if (!phone && name !== "narrow") { await t3.entry("branches").click({ modifiers: ["ControlOrMeta"] }); await t3.frame("page", "branches").locator("[data-row=old-search]").waitFor(SOON); await shot("page"); }
      await page.context().close();
    }
  if (only !== "stills") await record();
} finally { await shop.close(); }

async function record() {
  fs.rmSync(film, { recursive: true, force: true }); fs.mkdirSync(film, { recursive: true });
  const { page, t3, show } = await shop.open({ width: 1120, height: 700 });
  await show("dark-mode");
  await page.locator("[data-plugin-line=branches]").waitFor(SOON);
  await page.evaluate(() => {
    const hand = document.createElement("div");
    hand.id = "hand"; hand.style.cssText = "position:fixed;z-index:2147483647;left:0;top:0;pointer-events:none;transition:transform .55s cubic-bezier(.3,0,.2,1);transform:translate(640px,430px)";
    hand.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#000" stroke-width="1.4"/></svg>`;
    document.body.append(hand);
  });
  const frame = t3.frame("panel", "branches");
  await rest(800);
  const session = await page.context().newCDPSession(page), frames: { file: string; at: number }[] = [];
  session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => { const file = `${String(frames.length).padStart(4, "0")}.png`; fs.writeFileSync(path.join(film, file), Buffer.from(data, "base64")); frames.push({ file, at: metadata.timestamp ?? 0 }); void session.send("Page.screencastFrameAck", { sessionId }); });
  await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  await rest(1500);
  await press(page, page.locator("[data-composer-banner-stack]").getByRole("button", { name: "Show" }));
  await frame.locator("[data-row=dark-mode] .text[aria-expanded=true]").waitFor(SOON); await rest(1900);
  await press(page, frame.getByRole("button", { name: "Tell agents" })); await rest(1700);
  await press(page, frame.getByRole("button", { name: "Send" }));
  await frame.getByText("Sent to").waitFor(SOON); await rest(1900);
  await page.evaluate(() => { document.querySelector("#hand")!.remove(); }); await rest(200);
  await session.send("Page.stopScreencast");
  // A frame comes when something changes; the list says how long each stays.
  fs.writeFileSync(path.join(film, "list.txt"), `${frames.map(({ file, at }, place) => `file '${file}'\nduration ${Math.max(0.03, Math.min(1.8, (frames[place + 1]?.at ?? at + 1.5) - at)).toFixed(3)}`).join("\n")}\nfile '${frames.at(-1)!.file}'\n`);
  await page.context().close();
}
async function press(page: Page, target: Locator) {
  const box = (await target.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.evaluate(([x, y]) => { document.querySelector<HTMLElement>("#hand")!.style.transform = `translate(${x! - 4}px, ${y! - 2}px)`; }, [x, y]);
  await rest(750);
  await target.click();
}
