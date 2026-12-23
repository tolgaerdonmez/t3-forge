/** Makes docs/pictures/ again. Look at them before you commit them. */
import { inBrowser, prepareBrowser } from "../../cli/checks.ts";
import { pageFor } from "../../cli/pages.ts";
import { requireNode } from "../../cli/run.ts";
import { checkoutOf, fetchUpstream, pinned } from "../../cli/upstream.ts";

requireNode();
const upstream = pinned();
await Promise.all([fetchUpstream(upstream), prepareBrowser()]);
const CHECK_OURS = await pageFor(upstream.commit), CHECK_PLAIN = await pageFor(upstream.commit, { plain: true });
await inBrowser(["pictures"], { CHECK_T3: checkoutOf(upstream.commit), CHECK_OURS, CHECK_PLAIN }, ["--workers=2"]);
