/** What agents cost and how much of their limits is left, in the words of the mod API. No account, computer, project or thread leaves here. */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { UsageSummaryInput } from "@t3tools/contracts/usage";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { usageSummaryInput } from "@t3tools/client-runtime/state/usage";
import { resolveUsageAccess } from "@t3tools/client-runtime/state/usage-access";
import { type EnvironmentUsageStatus, mergeAnsweredUsage } from "@t3tools/client-runtime/state/usage-selection";
import { makeWindow } from "@t3tools/shared/usageFormat";
import { collectLimitAccounts, collectLimitPools, displayLimitWindows } from "@t3tools/shared/usageLimits";
import { AsyncResult } from "effect/reactivity";
import { providerClients } from "~/components/settings/providerDriverMeta";
import { PROVIDER_PRESENTATION } from "~/components/usage/usageProviders";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentPresentations } from "~/state/presentation";
import { serverEnvironment } from "~/state/server";
import { environmentSession } from "~/state/session";
import type { Limit, Spend, Usage } from "../shared/protocol.ts";

/** What T3 Code heard last. Asking here makes it ask no service. */
function limits(now: number): Limit[] {
  return collectLimitPools(collectLimitAccounts(appAtomRegistry.get(environmentPresentations.presentationsWithProvidersAtom)), now).flatMap((pool) => {
    const windows = displayLimitWindows(pool).map(({ id, kind, label, usedPercent, members, resets }) => {
      const next = resets.find(({ at }) => at > now);
      return { id, kind, label, usedPercent, minutes: members.find(({ window }) => window.windowDurationMins !== undefined)?.window.windowDurationMins ?? null, resetsAt: next ? new Date(next.at).toISOString() : null };
    });
    return windows.length === 0 ? [] : [{ service: pool.driver as string, name: providerClients.get(pool.driver)?.label ?? PROVIDER_DISPLAY_NAMES[pool.driver] ?? String(pool.driver), windows }];
  });
}

type Costs = Pick<Usage, "today" | "week">;
const NOTHING: Costs = { today: null, week: null };
const WAIT_MS = 5000, pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** `isAnew`: otherwise T3 Code gives what it has, however old. `isLate`: some answer is still on its way, and T3 Code goes on waiting for it. */
async function read(window: UsageSummaryInput, isAnew: boolean): Promise<Costs & { readonly isLate: boolean }> {
  const end = Date.now() + WAIT_MS;
  let isPartial = false, isLate = false;
  const accessTo = (id: EnvironmentId) => {
    const presentation = appAtomRegistry.get(environmentPresentations.presentationsAtom).get(id), session = appAtomRegistry.get(environmentSession.sessionStateAtom(id));
    return resolveUsageAccess({ connectionPhase: presentation?.connection.phase ?? "offline", session: AsyncResult.getOrElse(session, () => null), hasSessionError: session._tag === "Failure" });
  };
  const answered = (await Promise.all([...appAtomRegistry.get(environmentPresentations.presentationsAtom).keys()].map(async (environmentId): Promise<EnvironmentUsageStatus | null> => {
    while (accessTo(environmentId).isPending && Date.now() < end) await pause(100);
    const access = accessTo(environmentId);
    if (!access.canReadDiagnostics) { isPartial = true; isLate ||= access.isPending; return null; }
    const query = serverEnvironment.usageSummary({ environmentId, input: usageSummaryInput(window, appAtomRegistry.get(serverEnvironment.usageModelFilterAtom(environmentId))) });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      executeAtomQuery(appAtomRegistry, query, { refresh: isAnew, reportFailure: false, reportDefect: false }),
      new Promise<null>((resolve) => { timer = setTimeout(resolve, Math.max(0, end - Date.now()), null); }),
    ]);
    clearTimeout(timer);
    isLate ||= result === null;
    // Late or failed: the last one it had, as on T3 Code's own page.
    const summary = AsyncResult.getOrElse(appAtomRegistry.get(query), () => null);
    isPartial ||= summary === null || summary.sources.some(({ refreshing }) => refreshing === true);
    return summary && { environmentId, label: "", pinned: false, isPending: false, canReadDiagnostics: true, accessRequests: [], isConnected: true, error: null, summary };
  }))).filter((one) => one !== null);
  if (answered.length === 0) return { ...NOTHING, isLate };
  const spend = (day?: string): Spend => {
    const { costUsd, totalTokens, uncachedInputTokens, cachedInputTokens, cacheCreationTokens, costQuality, providers } = mergeAnsweredUsage(answered, day === undefined ? undefined : (bucket) => bucket.day === day);
    return {
      costUsd, tokens: totalTokens, inputTokens: uncachedInputTokens + cachedInputTokens + cacheCreationTokens, cachedTokens: cachedInputTokens, cacheSavedUsd: costQuality.cacheSavingsUsd, isPartial,
      services: providers.filter((one) => one.totalTokens > 0 || one.costUsd > 0).map((one) => ({ service: PROVIDER_PRESENTATION[one.provider].driverKind as string, name: PROVIDER_PRESENTATION[one.provider].label, costUsd: one.costUsd, tokens: one.totalTokens })),
    };
  };
  return { today: spend(window.untilDay), week: spend(), isLate };
}

/** For a read the servers go through files. So one serves all mods for a while, and none is made while nobody looks. */
const KEEP_MS = 3 * 60_000, TRY_AGAIN_MS = 30_000;
let last: { readonly until: number; readonly day: string; readonly isLate: boolean; readonly costs: Promise<Costs> } | null = null;

export async function usage(): Promise<Usage> {
  const window = makeWindow(7, new Date(), "day");
  if ((last === null || last.until < Date.now() || last.day !== window.untilDay) && document.visibilityState === "visible") {
    // What was late came in the meantime, so no new read for it.
    const reading = read(window, !last?.isLate).catch(() => ({ ...NOTHING, isLate: false })), mine = (last = { until: Date.now() + KEEP_MS, day: window.untilDay, isLate: false, costs: reading });
    void reading.then(({ today, isLate }) => { if ((isLate || today === null) && last === mine) last = { ...mine, isLate, until: Date.now() + TRY_AGAIN_MS }; });
  }
  const { today, week } = last ? await last.costs : NOTHING;
  return { today, week, limits: limits(Date.now()) };
}
