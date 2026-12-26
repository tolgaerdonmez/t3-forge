/**
 * A T3 Code server for the checks, from the same checkout as the page. It has a folder, a home and a port of its own and
 * never sees an installed T3 Code. Its threads come from T3 Code's replay agent, so no model runs.
 */
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { CACHE, ROOT } from "../../cli/run.ts";
import { NO_OPEN } from "./no-open.ts";

const THREADS = {
  card: ["Pick a name", "showcase"], notes: ["Notes for Monday", "showcase"], libraries: ["Compare two libraries", "showcase"], login: ["Fix the login page", "showcase"],
  // The only one that gets messages. All checks share the server, and a new answer or a working agent would be in the others' way.
  replies: ["Answer once more", "showcase"],
  alpha: ["Alpha lead", "showcase"], alpha1: ["Research", "showcase"], alpha2: ["Tidy the docs", "question"], alpha3: ["Update the backlog", "showcase"],
  beta: ["Beta lead", "showcase"], beta1: ["Write release notes", "showcase"], beta2: ["Check the mail template", "question"],
} as const;
export type ThreadName = keyof typeof THREADS;
type Sample = Readonly<Record<string, readonly [title: string, model: string]>>;
export interface T3 { readonly port: number; readonly environmentId: string; readonly threads: Record<ThreadName, string> }

const PROJECT = path.join(CACHE, "test/stage/project"), TRANSCRIPT = path.join(ROOT, "tests/fixtures/card_transcript.ndjson");

const clean = (home: string): NodeJS.ProcessEnv => ({
  HOME: path.join(home, "home"), T3CODE_HOME: path.join(home, "t3"), T3CODE_TELEMETRY_ENABLED: "false", T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD: "0", TZ: "UTC", LANG: "en_US.UTF-8",
  // Only node and the system's own tools: a real agent on this computer can't be found.
  PATH: `${NO_OPEN}:${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`,
});
/** For `node --import`. */
export const WITH_PARENT = path.join(import.meta.dirname, "with-parent.ts");
const bin = (checkout: string) => path.join(checkout, "apps/server/src/bin.ts");
export const t3Command = async (checkout: string, home: string, args: string[]) =>
  (await promisify(execFile)(process.execPath, [bin(checkout), ...args], { cwd: PROJECT, env: clean(home), maxBuffer: 10_000_000 })).stdout.trim();

const freePort = () => new Promise<number>((resolve) => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address() as net.AddressInfo; probe.close(() => resolve(port)); }); });
const until = async (what: string, test: () => Promise<unknown>, child: ChildProcess, ms = 30_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end && child.exitCode === null) { if (await test().catch(() => false)) return; await new Promise((resolve) => setTimeout(resolve, 100)); }
  throw new Error(child.exitCode === null ? `${what} took longer than ${ms / 1000} s` : `${what}: the server stopped, see server.log in .cache/test`);
};

async function serve(checkout: string, home: string): Promise<{ port: number; environmentId: string; child: ChildProcess }> {
  const port = await freePort(), log = fs.openSync(path.join(home, "server.log"), "a");
  const child = spawn(process.execPath, ["--import", WITH_PARENT, bin(checkout), "serve", "--base-dir", path.join(home, "t3"), "--host", "127.0.0.1", "--port", String(port), "--no-browser", PROJECT], { cwd: PROJECT, env: clean(home), stdio: ["pipe", log, log] });
  let environmentId = "";
  await until("T3 Code's test server", async () => {
    environmentId = ((await (await fetch(`http://127.0.0.1:${port}/.well-known/t3/environment`)).json()) as { environmentId: string }).environmentId;
    return environmentId;
  }, child);
  return { port, environmentId, child };
}
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const stop = (child: ChildProcess) => new Promise<void>((resolve) => { if (child.exitCode !== null) return resolve(); child.once("exit", () => resolve()); child.kill("SIGTERM"); setTimeout(() => child.kill("SIGKILL"), 5000).unref(); });

/** What T3 Code's database points at, so it keeps its place: the demo project and the replay agent. */
function stage(checkout: string): string {
  const folder = path.join(CACHE, "test/stage"), scripts = path.join(folder, "agent/scripts");
  fs.mkdirSync(path.join(folder, "project"), { recursive: true });
  fs.mkdirSync(path.join(scripts, "dev-replay"), { recursive: true });
  fs.writeFileSync(path.join(folder, "project/README.md"), "# Demo\n");
  // T3 Code's own agent, with our transcript in place of its showcase.
  fs.copyFileSync(path.join(checkout, "apps/server/scripts/dev-replay-agent.ts"), path.join(scripts, "dev-replay-agent.ts"));
  fs.copyFileSync(TRANSCRIPT, path.join(scripts, "dev-replay/showcase_transcript.ndjson"));
  fs.cpSync(path.join(checkout, "apps/server/testkit/fixtures/acp_elicitation"), path.join(folder, "agent/testkit/fixtures/acp_elicitation"), { recursive: true });
  return folder;
}

type SignIn = (t3: T3, home: string) => Promise<void>;
/** Making the threads and signing in takes a while, so a filled home is kept and copied for every run. */
async function seeded(checkout: string, signIn: SignIn, wanted: Sample): Promise<string> {
  const hash = createHash("sha256").update(checkout).update(fs.readFileSync(import.meta.filename)).update(fs.readFileSync(path.join(import.meta.dirname, "setup.ts"))).update(fs.readFileSync(TRANSCRIPT)).digest("hex").slice(0, 12);
  const seed = path.join(CACHE, "test", `seed-${hash}${wanted === THREADS ? "" : "-few"}`), home = `${seed}.new-${process.pid}`;
  if (fs.existsSync(seed)) return seed;
  fs.rmSync(home, { recursive: true, force: true });
  for (const dir of ["home", "t3/userdata"]) fs.mkdirSync(path.join(home, dir), { recursive: true });
  const agent = path.join(stage(checkout), "agent/scripts/dev-replay-agent.ts");
  fs.writeFileSync(path.join(home, "t3/userdata/settings.json"), JSON.stringify({
    // Otherwise T3 Code shows this computer's name, also in pictures that are published.
    environmentName: "Demo",
    providerInstances: { replay: { driver: "acpRegistry", displayName: "Replay", enabled: true, config: { source: "local", commandPath: process.execPath, commandArgs: [agent] } } } }));
  // T3 Code's default thread jumps are desktop-only; the checks run in a browser, so bind them there too.
  fs.writeFileSync(path.join(home, "t3/userdata/keybindings.json"), JSON.stringify(Array.from({ length: 9 }, (_, index) => ({ key: `mod+${index + 1}`, command: `thread.jump.${index + 1}`, when: "!modelPickerOpen" }))));
  const { child, port, environmentId } = await serve(checkout, home);
  try {
    await t3Command(checkout, home, ["project", "add", PROJECT]);
    const threads: Record<string, string> = {};
    for (const [name, [title, model]] of Object.entries(wanted)) {
      // The first one waits until the server has asked the agent for its models.
      await until(`the thread "${title}"`, async () => {
        const started = JSON.parse(await t3Command(checkout, home, ["thread", "start", ".", "Go", "--title", title, "--provider", "replay", "--model", model, "--json"])) as { threadId: string };
        return (threads[name] = started.threadId);
      }, child);
    }
    await until("the sample threads", async () => {
      const listed = JSON.parse(await t3Command(checkout, home, ["thread", "list", "--json"])) as { status: string; waitingForInput: boolean }[];
      return listed.every((thread) => thread.status === "completed" || thread.waitingForInput);
    }, child);
    await signIn({ port, environmentId, threads: threads as T3["threads"] }, home);
    fs.writeFileSync(path.join(home, "threads.json"), JSON.stringify(threads));
  } finally { await stop(child); }
  try { fs.renameSync(home, seed); }
  catch (error) {
    // Another check may have made the same seed at once; either is good.
    if (!fs.existsSync(seed)) throw error;
    fs.rmSync(home, { recursive: true, force: true });
  }
  return seed;
}

export async function startT3(checkout: string, signIn: SignIn, wanted: Sample = THREADS): Promise<T3 & { home: string; close: () => Promise<void> }> {
  stage(checkout);
  const seed = await seeded(checkout, signIn, wanted), home = path.join(CACHE, "test", `run-${process.pid}`);
  // What a killed run and older checks left behind.
  for (const name of fs.readdirSync(path.dirname(seed)))
    if (name.startsWith("run-") ? !isAlive(Number(name.slice(4))) : name.startsWith("seed-") && Date.now() - fs.statSync(path.join(path.dirname(seed), name)).mtimeMs > 86_400_000 * 14) fs.rmSync(path.join(path.dirname(seed), name), { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
  fs.cpSync(seed, home, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  const { port, environmentId, child } = await serve(checkout, home);
  return {
    port, environmentId, home, threads: JSON.parse(fs.readFileSync(path.join(home, "threads.json"), "utf8")) as T3["threads"],
    close: async () => { await stop(child); fs.rmSync(home, { recursive: true, force: true }); },
  };
}
