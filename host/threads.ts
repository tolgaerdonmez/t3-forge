/** T3 Code's threads in the words of the plugin API. T3 Code may rename its own; this is where the two meet. */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { readProjects, readVisibleThreadShells } from "~/state/entities";
import type { Section, ThreadInfo } from "../shared/protocol.ts";
import { threadKey } from "./list/arrange.ts";
import { seenThreads } from "./list/state.ts";

const STATUS: Record<ReturnType<typeof resolveThreadListStatus>, ThreadInfo["status"]> = {
  approval: "waiting-for-you", input: "waiting-for-you", action: "waiting-for-you", request: "waiting-for-you",
  preparing: "working", working: "working", waiting: "working",
  failed: "failed", limited: "failed",
  ready: "idle", connecting: "idle", reconnecting: "idle", offline: "idle",
};

export function threadInfo(thread: EnvironmentThreadShell, section: Section, projects = projectNames()): ThreadInfo {
  return {
    id: threadKey(thread), environmentId: thread.environmentId, threadId: thread.id,
    title: thread.title, link: formatThreadLink({ environmentId: thread.environmentId, threadId: thread.id }, thread.title), section, status: STATUS[resolveThreadListStatus(thread)],
    project: projects.get(`${thread.environmentId}:${thread.projectId}`) ?? null, group: thread.group?.name ?? null, pinned: thread.pinnedAt != null,
    model: thread.modelSelection.model, branch: thread.branch, createdAt: thread.createdAt, askedAt: thread.latestUserMessageAt ?? null,
  };
}
const projectNames = () => new Map(readProjects().map((project) => [`${project.environmentId}:${project.id}`, project.title]));

/** Settled threads can be thousands; a plugin gets the newest of them. */
const PER_SECTION = 1000;
export function listedThreads(): ThreadInfo[] {
  const projects = projectNames(), seen = seenThreads();
  // The sidebar isn't there on a small screen.
  if (!seen) return readVisibleThreadShells().map((thread) => threadInfo(thread, thread.settledOverride === "settled" ? "settled" : thread.pinnedAt != null ? "pinned" : "active", projects));
  return seen.flatMap(([section, threads]) => threads.slice(0, PER_SECTION).map((thread) => threadInfo(thread, section, projects)));
}
export const isThread = (environmentId: unknown, threadId: unknown) =>
  [...readVisibleThreadShells(), ...(seenThreads() ?? []).flatMap(([, threads]) => threads)].some((thread) => thread.environmentId === environmentId && thread.id === threadId);
