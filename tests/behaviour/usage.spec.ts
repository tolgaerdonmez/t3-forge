/** What a mod hears of costs and limits through t3.usage(), and whose they are is not in it. Its own server and mods: it changes T3 Code's settings. */
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test as base } from "@playwright/test";
import type { Usage } from "../../shared/protocol.ts";
import { type Apart, startApart } from "../support/apart.ts";
import { expect } from "../support/desk.ts";

const test = base.extend<{ view: Awaited<ReturnType<Apart["open"]>> }, { apart: Apart }>({
  apart: [async ({}, use) => { const apart = await startApart(); await use(apart); await apart.close(); }, { scope: "worker", timeout: 180_000 }],
  view: async ({ apart }, use) => { const view = await apart.open(); await use(view); await view.page.context().close(); },
});
test.describe.configure({ mode: "serial", timeout: 60_000 });
const SOON = { timeout: 20_000 };

/** A hub of accounts, which T3 Code can read limits from: two of one service, one of another. */
async function accounts() {
  const seconds = (hours: number) => Math.round(Date.now() / 1000 + hours * 3600), used: Record<string, number> = { a: 40, b: 20 };
  const codex = (id: string) => ({ plan_type: "pro", rate_limit: { primary_window: { used_percent: used[id], reset_at: seconds(2), limit_window_seconds: 18_000 }, secondary_window: { used_percent: used[id]! / 2, reset_at: seconds(90), limit_window_seconds: 604_800 } } });
  const claude = { five_hour: { utilization: 91, resets_at: new Date(Date.now() + 3_600_000).toISOString() }, seven_day: { utilization: 73, resets_at: null } };
  const files = ["a", "b", "c"].map((id) => ({ id: `${id}.json`, auth_index: id, provider: id === "c" ? "claude" : "codex", email: `${id}.secret@example.org` }));
  let asked = 0;
  const server = http.createServer(async (request, response) => {
    let body = ""; for await (const chunk of request) body += String(chunk);
    const { auth_index: id = "", url = "" } = JSON.parse(body || "{}") as { auth_index?: string; url?: string };
    if (url.endsWith("/usage")) asked++;
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(request.url!.endsWith("/auth-files") ? { files } : request.url!.includes("/models") ? { models: [] } : url.endsWith("credits") ? { status_code: 200, body: '{"credits":[]}' } : { status_code: 200, body: JSON.stringify(id === "c" ? claude : codex(id)) }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked: () => asked, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

test("a mod with the right hears what T3 Code's own page knows of costs and limits, and whose they are is not in it", async ({ apart, view }) => {
  const hub = await accounts(), settings = path.join(apart.home, "t3/userdata/settings.json"), HOUR = 3_600_000, MODS = ["costs", "costs-two", "no-right"];
  const original = fs.readFileSync(settings, "utf8"), before = JSON.parse(original) as { providerInstances: object };
  let held: (() => void)[] | null = null;
  try {
    // What an agent leaves behind: one answer of today, one of three days ago, one too old for the week.
    const answer = (hours: number, id: string, cached: number) => JSON.stringify({ type: "assistant", timestamp: new Date(Date.now() - hours * HOUR).toISOString(), sessionId: "s1", requestId: id, message: { id, model: "secret-model", usage: { input_tokens: 1_000_000, cache_read_input_tokens: cached, output_tokens: 500_000 } } });
    fs.mkdirSync(path.join(apart.home, "home/.claude/projects/secret-project"), { recursive: true });
    fs.writeFileSync(path.join(apart.home, "home/.claude/projects/secret-project/s1.jsonl"), `${[answer(0, "m1", 8_000_000), answer(72, "m2", 0), answer(24 * 20, "m3", 0)].join("\n")}\n`);
    fs.writeFileSync(settings, JSON.stringify({ ...before, providerInstances: { ...before.providerInstances, claudeAgent: { driver: "claudeAgent", enabled: true, usageAccess: "allowed" }, codex: { driver: "codex", enabled: true, usageAccess: "denied" } },
      usageLimitSources: { h: { kind: "cliproxy", label: "Secret hub", url: hub.url, managementKey: "k", enabled: true } },
      usagePriceOverrides: { "secret-model": { inputCostPerMillionTokens: 1, outputCostPerMillionTokens: 2, cacheReadCostPerMillionTokens: 0.1 } } }));
    await expect.poll(hub.asked, SOON).toBeGreaterThanOrEqual(3);

    const page = `<script src="@page.js"></script><button id="ask">Ask</button><pre id="out"></pre><script type="module">ask.onclick = async () => { out.textContent = ""; out.textContent = await t3.usage().then(JSON.stringify, (error) => "refused: " + error.message); };</script>`;
    const manifest = (uses: string[]) => JSON.stringify({ api: 1, title: "Costs", icon: "$", version: "1", places: { top: "index.html" }, uses });
    for (const id of MODS) { apart.desk.write(id, "index.html", page); apart.desk.write(id, "mod.json", manifest(id === "no-right" ? [] : ["usage"])); }
    // What T3 Code's page asks its server for: costs, and the services for their limits. The second it does by itself, too, when it opens.
    const reads: string[] = [], refreshes: string[] = [];
    const count = (message: string | Buffer) => { for (const [name] of String(message).matchAll(/server\.(getUsageSummary|refresh\w+)/g)) (name.endsWith("Summary") ? reads : refreshes).push(name); };
    // A computer that answers slowly: what its server says waits.
    await view.page.routeWebSocket(/\/ws/, (page) => { const server = page.connectToServer(); server.onMessage((message) => { if (held) held.push(() => page.send(message)); else page.send(message); }); page.onMessage((message) => { count(message); server.send(message); }); });
    await view.show("checkout");
    const ask = async (id: string) => { const frame = view.t3.frame("top", id), out = frame.locator("#out"); await frame.getByRole("button", { name: "Ask" }).click(SOON); await expect(out).not.toBeEmpty(SOON); return (await out.textContent())!; };
    expect(await ask("no-right")).toMatch(/^refused: "usage" needs "usage"/);
    expect(reads).toEqual([]);

    const refreshed = [...refreshes], said = await ask("costs-two"), usage = JSON.parse(said) as Usage;
    expect(usage.today).toEqual({ costUsd: expect.closeTo(2.8), tokens: 9_500_000, inputTokens: 9_000_000, cachedTokens: 8_000_000, cacheSavedUsd: expect.closeTo(7.2), isPartial: false, services: [{ service: "claudeAgent", name: "Claude Code", costUsd: expect.closeTo(2.8), tokens: 9_500_000 }] });
    expect(usage.week).toMatchObject({ costUsd: expect.closeTo(4.8), tokens: 11_000_000 });
    const limits = Object.fromEntries(usage.limits.map(({ service, windows }) => [service, windows.map(({ kind, usedPercent, minutes }) => [kind, usedPercent, minutes])]));
    expect(limits).toEqual({ codex: [["session", 30, 300], ["weekly", 15, 10_080]], claudeAgent: [["session", 91, 300], ["weekly", 73, 10_080]] });
    const session = usage.limits.find(({ service }) => service === "codex")!.windows[0]!;
    expect(Math.abs(Date.parse(session.resetsAt!) - Date.now() - 2 * HOUR)).toBeLessThan(120_000);
    // Nothing in it says whose they are.
    for (const secret of ["secret", "example.org", "Secret hub", "Pro", "Demo", "shop", apart.home, "s1"]) expect(said).not.toContain(secret);

    // One read serves every mod for a while, and a window nobody sees makes none.
    const once = reads.length, later = (minutes: number, visible: boolean) => view.page.evaluate(([ms, state]) => { const now = (window as any).realNow ??= Date.now; Date.now = () => now() + ms; Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state }); }, [minutes * 60_000, visible ? "visible" : "hidden"] as const);
    for (const id of ["costs", "costs-two", "costs"]) expect(JSON.parse(await ask(id))).toEqual(usage);
    expect(refreshes).toEqual(refreshed);
    // T3 Code itself would read again after two minutes.
    await later(2.5, true);
    await ask("costs");
    expect(reads.length).toBe(once);
    await later(4, false);
    expect(JSON.parse(await ask("costs"))).toMatchObject({ today: usage.today, week: usage.week });
    expect(reads.length).toBe(once);
    await later(4, true);
    await ask("costs");
    expect(reads.length).toBeGreaterThan(once);

    // The next read is late: the last numbers come, and what was on its way serves the next question.
    held = [];
    await later(8, true);
    const asked = reads.length;
    expect(JSON.parse(await ask("costs"))).toMatchObject({ today: usage.today, week: usage.week });
    expect(reads.length).toBe(asked + 1);
    for (const send of held.splice(0)) send();
    held = null;
    await later(9, true);
    expect(JSON.parse(await ask("costs-two"))).toMatchObject({ today: usage.today, week: usage.week });
    expect(reads.length).toBe(asked + 1);

    // T3 Code's own page, of the same seven days.
    await view.page.evaluate(() => localStorage.setItem("t3code:usage-page-preferences:v1", JSON.stringify({ metric: "cost", windowDays: 7 })));
    await view.page.goto(new URL("/usage", view.page.url()).href);
    await expect(view.page.getByRole("dialog", { name: "Usage" }).getByText("$4.80").first()).toBeVisible(SOON);
  } finally {
    // Playwright 1.64 has no unrouteWebSocket: the route lives on this test's own page, whose context the fixture closes.
    fs.writeFileSync(settings, original);
    await view.page.evaluate(() => {
      const realNow = (window as typeof window & { realNow?: typeof Date.now }).realNow;
      if (realNow) { Date.now = realNow; delete (window as typeof window & { realNow?: unknown }).realNow; }
      Reflect.deleteProperty(document, "visibilityState");
    }).catch(() => {});
    held = null;
    await hub.close();
    for (const id of MODS) fs.rmSync(path.join(apart.desk.own, id), { recursive: true, force: true });
  }
});
