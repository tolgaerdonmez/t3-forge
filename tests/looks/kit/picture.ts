/** Draws docs/design.png, every part in light and dark: node tests/looks/kit/picture.ts */
import fs from "node:fs";
import path from "node:path";
import { prepareBrowser } from "../../../cli/checks.ts";
import { ROOT } from "../../../cli/run.ts";
import { THEMES } from "../../../cli/stand/stand.ts";
import { iconStyles } from "../../../shared/icons.ts";
import { OURS } from "./ours.ts";

const css = fs.readFileSync(path.join(ROOT, "api/base.css"), "utf8").replace(/@import[^;]*;/, `@layer t3 { ${iconStyles(JSON.parse(fs.readFileSync(path.join(ROOT, "shared/icons.json"), "utf8")) as Record<string, string>)} }`);
const part = (...names: string[]) => names.map((name) => OURS[name]).join("");
const ROWS: [string, string][] = [
  ["Buttons", part("primary", "button", "button, icon", "ghost", "danger", "square small")], ["Sizes", part("button", "button small", "button tiny")],
  ["Fields", `<input placeholder="A note"><select><option>By name</option></select>`], ["On and off", part("checkbox", "checkbox on", "radio", "radio on", "switch", "switch on")],
  ["One of a few", part("segmented")], ["Tabs", `<div class="tabs"><button aria-selected="true">Notes</button><button>Files</button></div>`],
  ["Badges", part("badge", "badge info", "badge success", "badge warning", "badge error") + "<kbd>K</kbd>"],
  ["Answers", `<div class="card" style="width: 100%"><h3>Release today or on Monday?</h3><small>All checks are green.</small><div style="margin: 6px -6px -6px"><button class="option" aria-pressed="true"><i class="radio"></i><span>Today<small>Then it is done</small></span><kbd>1</kbd></button><button class="option" aria-pressed="false"><i class="radio"></i><span>Monday<small>Everyone is back</small></span><kbd>2</kbd></button></div></div>`],
  ["Rows", `<ul class="rows"><li><button class="row" aria-current="true"><i class="icon-file-text"></i><span>Notes</span><small>2 h</small></button></li><li><button class="row"><i class="icon-folder"></i><span>Pictures</span><small>1 d</small></button></li></ul>`],
  ["Two lines", `<div style="width: 100%">${part("rows")}</div>`], ["Cards to pick", `<div class="choices" style="width: 100%">${part("choice, chosen")}${part("choice").replace(">1<", ">2<").replace("Blue", "Orange").replace("Calm", "Loud")}</div>`], ["How far", `<div style="width: 100%">${part("progress")}</div>`], ["Keys", `<div style="width: 100%">${part("keys")}</div>`],
  ["Menu", `<div class="menu"><button><i class="icon-pencil"></i>Rename</button><button><i class="icon-copy"></i>Copy link</button><hr><button class="danger"><i class="icon-trash-2"></i>Delete</button></div>`],
  ["Notices", `<div style="display: grid; gap: 6px; width: 100%">${part("notice", "notice warning", "notice error")}</div>`], ["Nothing there", `<div style="width: 100%">${part("empty")}</div>`],
];
const side = (scheme: "light" | "dark") => `<section ${scheme === "dark" ? "data-dark" : ""} style="${Object.entries(THEMES[scheme].variables).map(([name, value]) => `${name}: ${value.replaceAll('"', "'")}`).join("; ")}; color-scheme: ${scheme}; background: var(--background); color: var(--foreground); padding: 20px; display: grid; grid-template-columns: 84px 1fr; gap: 14px; align-content: start">${ROWS.map(([name, html]) => `<small style="padding-top: 6px">${name}</small><div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-width: 0">${html}</div>`).join("")}</section>`;
process.env.PLAYWRIGHT_BROWSERS_PATH = await prepareBrowser();
const { chromium } = await import("@playwright/test"), browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1040, height: 900 }, deviceScaleFactor: 2 });
// Both schemes on one page: what usually stands on <html> stands on each half here.
await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css.replaceAll(":root[data-dark]", "[data-dark]").replaceAll(/:root(?=[ {])/g, ":root, section")}</style><body style="padding: 0; display: grid; grid-template-columns: 1fr 1fr">${side("light")}${side("dark")}</body>`);
await page.screenshot({ path: path.join(ROOT, "docs/design.png"), fullPage: true });
await browser.close();
