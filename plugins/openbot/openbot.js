// Talks to an OpenBot on this computer through its Local scripts API, as its docs/automation.md describes it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Where OpenBot writes the address and the token, new ones at every start. */
export function usualFolder() {
  if (process.platform === "darwin") return path.join(os.homedir(), "Library/Application Support/OpenBot/automation");
  if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData/Roaming"), "OpenBot/automation");
  return path.join(os.homedir(), ".config/OpenBot/automation");
}

/** `away`: nobody answered, so nobody knows whether the request arrived. `status`: OpenBot said no. */
export class Refused extends Error {
  constructor(message, { away = false, status = 0 } = {}) { super(message); this.away = away; this.status = status; }
}
export const NOT_RUNNING = "OpenBot isn't running, or no agent has Local scripts turned on.";

const LIMIT_MS = 10_000;
export function connect(folder) {
  // Read for every request and kept nowhere.
  const access = () => {
    let url, token;
    try { [url, token] = ["url", "token"].map((name) => fs.readFileSync(path.join(folder, name), "utf8").trim()); } catch { throw new Refused(NOT_RUNNING, { status: -1 }); }
    // The token goes to this computer and nowhere else, whatever the file says.
    if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url) || !/^[\w-]+$/.test(token)) throw new Refused("OpenBot's files hold no address on this computer.", { status: -1 });
    return { url, token };
  };
  async function ask(method, route, body) {
    const { url, token } = access();
    let response, text;
    try {
      response = await fetch(url + route, {
        method, redirect: "error", signal: AbortSignal.timeout(LIMIT_MS),
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      text = await response.text();
    } catch { throw new Refused("OpenBot doesn't answer.", { away: true }); }
    let value = null;
    try { value = JSON.parse(text); } catch { /* the status says enough */ }
    if (!response.ok) throw new Refused(typeof value?.error === "string" ? value.error.slice(0, 500) : `OpenBot answered ${response.status}.`, { status: response.status });
    return value;
  }
  const at = (agent, rest) => `/v1/agents/${encodeURIComponent(agent)}/${rest}`;
  return {
    agents: () => ask("GET", "/v1/agents"),
    /** Questions, permissions and browser hand-overs that wait for a person. */
    pending: (agent) => ask("GET", at(agent, "pending")),
    /** Into the agent's main chat. The same id twice is one message, for 24 hours. */
    send: (agent, text, id) => ask("POST", at(agent, "messages"), { text, clientMessageId: id }),
    delivery: (agent, id) => ask("GET", at(agent, `deliveries/${encodeURIComponent(id)}`)),
    answer: (agent, request, answers) => ask("POST", at(agent, `prompts/${encodeURIComponent(request)}/answer`), { answers }),
    decide: (agent, request, decision) => ask("POST", at(agent, `approvals/${encodeURIComponent(request)}/respond`), { decision }),
  };
}
