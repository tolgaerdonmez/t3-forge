// Makes an invented project in git, "shop", with every kind of branch the plugin tells apart. The checks and the pictures use it.
// By hand: node make.js <empty folder>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DAY = 86_400_000;
/** One repository, with a git that knows nothing of yours. `ago`: days. */
export function repository(folder, trunk = "main") {
  fs.mkdirSync(folder, { recursive: true });
  const git = (args, { ago = 0, at = folder } = {}) => {
    const when = new Date(Date.now() - ago * DAY).toISOString();
    return execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], { cwd: at, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { PATH: process.env.PATH, HOME: folder, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Sam", GIT_AUTHOR_EMAIL: "sam@example.org", GIT_COMMITTER_NAME: "Sam", GIT_COMMITTER_EMAIL: "sam@example.org", GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } }).trim();
  };
  const write = (files, { at = folder, ago = 0 } = {}) => {
    for (const [name, text] of Object.entries(files)) {
      const file = path.join(at, name);
      if (text === null) { fs.rmSync(file); continue; }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
      const when = new Date(Date.now() - ago * DAY);
      fs.utimesSync(file, when, when);
    }
  };
  const commit = (message, files, { at = folder, ago = 0 } = {}) => { write(files, { at, ago }); git(["add", "-A"], { at }); git(["commit", "-q", "--allow-empty", "-m", message], { at, ago }); return git(["rev-parse", "HEAD"], { at }); };
  git(["init", "-q", "-b", trunk]);
  return {
    folder, git, write, commit, trunk,
    /** A branch, and a worktree beside the project's folder when `tree` is given. */
    branch(name, { tree, from = trunk, ago = 0 } = {}) {
      if (!tree) { git(["branch", "--no-track", name, from], { ago }); return null; }
      const at = path.join(path.dirname(folder), tree);
      git(["worktree", "add", "-q", "--no-track", "-b", name, at, from], { ago });
      return at;
    },
    /** Commits on a branch without a worktree, and goes back. */
    on(name, message, files, options = {}) { git(["switch", "-q", name]); const made = commit(message, files, options); git(["switch", "-q", trunk]); return made; },
  };
}

const settings = (theme, pay) => `export const settings = {\n  title: "Shop",\n  language: "en",\n  theme: "${theme}",\n  currency: "EUR",\n  payment: "${pay}",\n  shipping: "standard",\n};\n`;
const START = { "README.md": "# Shop\n", "src/settings.tsx": settings("light", "invoice"), "src/login.ts": "export const login = (name) => name;\n", "src/search.ts": "export const search = () => [];\n", "src/cart.ts": "export const cart = [];\n", ".gitignore": "node_modules\n*.local\n" };

/** What the agents were asked for, by branch: the worktree's name, and how many days ago it began. */
export const WORK = { "fix/login-bug": ["login", 4], "dark-mode": ["dark", 1], checkout: ["checkout", 1], "old-search": ["search", 10] };

/** @returns {{ folder: string, trees: Record<string, string>, repo: ReturnType<typeof repository> }} */
export function shop(root) {
  const repo = start(root);
  return fill(repo, Object.fromEntries(Object.entries(WORK).map(([branch, [name, ago]]) => [name, repo.branch(branch, { tree: `shop-${name}`, ago })])));
}
export function start(root) {
  const repo = repository(path.join(root, "shop"));
  repo.commit("Start the shop", START, { ago: 30 });
  return repo;
}
/** The agents' work, in the worktrees they were given. */
export function fill(repo, trees) {
  // Merged on a server as one commit: git itself doesn't call this merged.
  repo.commit("Find the bug", { "src/login.ts": "export const login = (name) => name.trim();\n" }, { at: trees.login, ago: 4 });
  repo.commit("Test it", { "src/login.test.ts": "// trims\n" }, { at: trees.login, ago: 3 });
  repo.git(["merge", "-q", "--squash", "fix/login-bug"]); repo.commit("Fix the login bug (#12)", {}, { ago: 2 });
  repo.write({ "notes.local": "try again\n" }, { at: trees.login });

  repo.commit("Add a dark theme", { "src/theme.ts": "export const dark = {};\n" }, { at: trees.dark, ago: 0.2 });
  repo.commit("Choose the theme in the settings", { "src/settings.tsx": settings("system", "invoice").replace('currency: "EUR"', 'currency: "EUR", dark: true') }, { at: trees.dark, ago: 0.05 });

  repo.commit("Pay by card", { "src/pay.ts": "export const pay = () => {};\n" }, { at: trees.checkout, ago: 0.4 });
  repo.commit("Keep the cart", { "src/cart.ts": "export const cart = new Map();\n" }, { at: trees.checkout, ago: 0.3 });
  repo.commit("Card is the usual way to pay", { "src/settings.tsx": settings("light", "card").replace('currency: "EUR"', 'currency: "USD"') }, { at: trees.checkout, ago: 0.2 });
  repo.commit("Say thank you", { "src/thanks.ts": "export const thanks = 1;\n" }, { at: trees.checkout, ago: 0.1 });

  repo.commit("Try another search", { "src/search.ts": "export const search = (word) => [word];\n" }, { at: trees.search, ago: 9.2 });
  repo.write({ "src/index.ts": "// words\n", "src/words.ts": "// more words\n", "src/search.ts": "export const search = (word) => [word, word];\n" }, { at: trees.search, ago: 9.1 });
  return { folder: repo.folder, trees, repo };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const root = path.resolve(process.argv[2] ?? "");
  if (!process.argv[2] || (fs.existsSync(root) && fs.readdirSync(root).length > 0)) { console.error("Name an empty folder"); process.exit(1); }
  console.log(shop(root).folder);
}
