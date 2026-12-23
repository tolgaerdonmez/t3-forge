// Stands in for OpenBot: the part of its Local scripts API this plugin uses, by OpenBot's docs/automation.md and the behavior
// of its server. Invented agents, no model, nothing is run. To try the plugin without OpenBot:
//   node sample/stand-in.js <folder>    and {"folder": "<folder>"} in <data folder>/openbot/settings.json
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const BODY_LIMIT = 32 * 1024;

/** An agent may have `hears(text, delivery)`: what it does with a new message. `lose`: the next one arrives, its receipt does not. */
export async function startStandIn(folder, { agents = [], perHour = 30 } = {}) {
  const token = randomBytes(32).toString("base64url"), all = new Map(agents.map((agent) => [agent.id, { on: true, deliveries: new Map(), keys: new Map(), sent: 0, ...agent,
    // Lists of its own: an answer takes something out of them.
    prompts: [...(agent.prompts ?? [])], approvals: [...(agent.approvals ?? [])], browserTakeovers: [...(agent.browserTakeovers ?? [])] }]));
  /** Every request, and what was answered or decided. */
  const heard = [];
  const server = http.createServer(async (request, response) => {
    const say = (status, value) => response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(value));
    if (request.headers.host !== `127.0.0.1:${server.address().port}` || request.headers.origin !== undefined) return say(403, { error: "forbidden" });
    if (request.headers.authorization !== `Bearer ${token}`) return say(401, { error: "unauthorized" });
    if (request.url === "/v1/agents") return say(200, [...all.values()].filter((agent) => agent.on).map(({ id, name }) => ({ id, name, routines: [] })));
    const [, id, route, inner] = /^\/v1\/agents\/([^/]+)\/(messages|pending|deliveries|prompts|approvals)(?:\/([^/]+))?(?:\/(?:answer|respond))?$/.exec(request.url) ?? [];
    const agent = id && all.get(decodeURIComponent(id)), wanted = inner && decodeURIComponent(inner);
    if (!agent) return say(404, { error: "not found" });
    if (!agent.on) return say(403, { error: "Local scripts are off for this agent." });
    if (request.method === "GET" && route === "pending") return say(200, { prompts: agent.prompts, approvals: agent.approvals, browserTakeovers: agent.browserTakeovers });
    if (request.method === "GET" && route === "deliveries") { const found = agent.deliveries.get(wanted); return found ? say(200, found) : say(404, { error: "not found" }); }
    if (request.method !== "POST") return say(405, { error: "method not allowed" });
    if (request.headers["content-type"] !== "application/json") return say(415, { error: "Content-Type must be application/json." });
    let body = "";
    for await (const chunk of request) body += chunk;
    if (body.length > BODY_LIMIT) return say(413, { error: "The request body is too large." });
    const value = JSON.parse(body);
    heard.push({ agent: agent.id, route, ...(wanted ? { request: wanted } : {}), ...value });
    if (route === "messages") {
      if (typeof value.text !== "string" || !value.text.trim() || typeof value.clientMessageId !== "string" || !value.clientMessageId) return say(400, { error: "text is invalid." });
      if (agent.sent++ >= perHour) return say(429, { error: `This agent got its limit of ${perHour} requests from local scripts in the last hour.` });
      // The same key again gives the first receipt.
      const old = agent.keys.get(value.clientMessageId), delivery = old ?? { id: randomUUID(), status: "queued", turnId: null, error: null, answer: null };
      agent.keys.set(value.clientMessageId, delivery);
      agent.deliveries.set(delivery.id, delivery);
      if (agent.lose) { agent.lose = false; return void response.destroy(); }
      say(202, { messageId: randomUUID(), deliveries: [{ id: delivery.id, recipientAgentId: agent.id, status: delivery.status, position: 0 }] });
      if (!old) agent.hears?.(value.text, delivery);
      return;
    }
    const waiting = route === "prompts" ? agent.prompts : agent.approvals, at = waiting.findIndex((one) => one.requestId === wanted);
    if (route === "prompts" ? typeof value.answers !== "object" : !["accept", "decline"].includes(value.decision)) return say(400, { error: "answers is required." });
    if (at < 0 || waiting[at].requiresOpenBot) return say(409, { error: "This request is no longer active." });
    waiting.splice(at, 1);
    say(200, { ok: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`, files = { url, token, headers: `Authorization: Bearer ${token}\n` };
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), content, { mode: 0o600 });
  return {
    url, token, heard, agent: (id) => all.get(id),
    /** The last thing written to an agent goes on: { status, answer, error }. */
    turn(id, change) { Object.assign([...all.get(id).deliveries.values()].at(-1), { turnId: randomUUID() }, change); },
    async close() { for (const name of Object.keys(files)) fs.rmSync(path.join(folder, name), { force: true }); server.closeAllConnections(); await new Promise((done) => server.close(done)); },
  };
}

export const TEAM = [
  { id: "agent-mira", name: "Mira" }, { id: "agent-otto", name: "Otto" }, { id: "agent-lumi", name: "Lumi" }, { id: "agent-basil", name: "Basil" }, { id: "agent-wren", name: "Wren" },
];
export const QUESTION = {
  requestId: "ask-1", requiresOpenBot: false,
  questions: [{ id: "day", header: "Release", question: "When should the newsletter go out?", options: [{ label: "Today", description: "The draft is ready" }, { label: "Monday", description: "More people read it then" }] }],
};
export const PERMISSION = { requestId: "allow-1", agentId: "agent-lumi", threadId: "t", turnId: "u", kind: "command", command: "npm run build -- --out ./site", cwd: "/demo/garden-site", reason: "Build the site to look at the new page", grantRoot: null, permissions: null };

if (process.argv[1] === import.meta.filename) {
  const folder = process.argv[2];
  if (!folder) throw new Error("Which folder?");
  const after = (ms, work) => void setTimeout(work, ms);
  const hears = (text, delivery) => {
    after(800, () => Object.assign(delivery, { status: "running", turnId: randomUUID() }));
    after(6000, () => Object.assign(delivery, { status: "completed", answer: `You wrote:\n\n\`\`\`\n${text}\n\`\`\`\n\nThis is a stand-in, **no agent** has read it.` }));
  };
  const agents = TEAM.map((agent) => ({ ...agent, hears, ...(agent.name === "Otto" ? { prompts: [QUESTION] } : agent.name === "Lumi" ? { approvals: [PERMISSION] } : {}) }));
  const { url, close } = await startStandIn(folder, { agents });
  console.log(`A stand-in for OpenBot answers on ${url}. Stop it with Ctrl+C.`);
  process.on("SIGINT", () => void close().then(() => process.exit()));
}
