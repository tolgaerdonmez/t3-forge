/** T3 Code's threads in the words of the plugin API. T3 Code may rename its own; this is where the two meet. */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { resolveThreadProviderStack } from "@t3tools/client-runtime/state/models";
import { sidebarProviderEntriesAtom } from "~/components/Sidebar";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { readProjects, readVisibleThreadShells } from "~/state/entities";
import { environmentSummaries } from "~/state/presentation";
import type { Section, ThreadInfo } from "../shared/protocol.ts";
import { threadKey } from "./list/arrange.ts";
import { seenThreads } from "./list/state.ts";

const STATUS: Record<ReturnType<typeof resolveThreadListStatus>, ThreadInfo["status"]> = {
  approval: "waiting-for-you", input: "waiting-for-you", action: "waiting-for-you", request: "waiting-for-you",
  preparing: "working", working: "working", waiting: "working",
  failed: "failed", limited: "failed",
  ready: "idle", connecting: "idle", reconnecting: "idle", offline: "idle",
};

function threadInfo(thread: EnvironmentThreadShell, section: Section, { projects, devices, harnesses }: Names): ThreadInfo {
  return {
    id: threadKey(thread), environmentId: thread.environmentId, threadId: thread.id,
    title: thread.title, link: formatThreadLink({ environmentId: thread.environmentId, threadId: thread.id }, thread.title), section, status: STATUS[resolveThreadListStatus(thread)],
    project: projects.get(`${thread.environmentId}:${thread.projectId}`) ?? null, group: thread.group?.name ?? null, pinned: thread.pinnedAt != null,
    harness: harnesses.get(thread.environmentId)?.get(resolveThreadProviderStack(thread).at(-1)!)?.displayName ?? null, model: thread.modelSelection.model,
    device: devices.get(thread.environmentId) ?? null, branch: thread.branch, createdAt: thread.createdAt, askedAt: thread.latestUserMessageAt ?? null, activeAt: resolveThreadActivityTimestamp(thread),
  };
}
type Names = ReturnType<typeof names>;
const names = () => ({
  projects: new Map(readProjects().map((project) => [`${project.environmentId}:${project.id}`, project.title])),
  devices: new Map(appAtomRegistry.get(environmentSummaries.identitiesAtom).map(({ environmentId, label }) => [environmentId as string, label])),
  harnesses: appAtomRegistry.get(sidebarProviderEntriesAtom),
});

const sectionOf = (thread: EnvironmentThreadShell): Section => (thread.settledOverride === "settled" ? "settled" : thread.pinnedAt != null ? "pinned" : "active");
/** One thread, wherever the sidebar has it. */
export const infoOf = (thread: EnvironmentThreadShell) => threadInfo(thread, seenThreads()?.find(([, threads]) => threads.some((one) => one.id === thread.id && one.environmentId === thread.environmentId))?.[0] ?? sectionOf(thread), names());
/** Settled threads can be thousands; a plugin gets the newest of them. */
const PER_SECTION = 1000;
export function listedThreads(): ThreadInfo[] {
  const known = names(), seen = seenThreads();
  // The sidebar isn't there on a small screen.
  if (!seen) return readVisibleThreadShells().map((thread) => threadInfo(thread, sectionOf(thread), known));
  return seen.flatMap(([section, threads]) => threads.slice(0, PER_SECTION).map((thread) => threadInfo(thread, section, known)));
}
export const isThread = (environmentId: unknown, threadId: unknown) =>
  [...readVisibleThreadShells(), ...(seenThreads() ?? []).flatMap(([, threads]) => threads)].some((thread) => thread.environmentId === environmentId && thread.id === threadId);
