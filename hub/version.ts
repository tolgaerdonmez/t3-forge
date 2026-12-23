import fs from "node:fs";
import path from "node:path";

/** Of this project, as this process runs it. */
export const VERSION = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../package.json"), "utf8")) as { version: string }).version;
