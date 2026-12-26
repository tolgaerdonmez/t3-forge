/** T3 Code's threads in the words of the mod API. T3 Code may rename its own; this is where the two meet. */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { hasUnseenCompletion, resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { resolveThreadProviderStack } from "@t3tools/client-runtime/state/models";
import { sidebarProviderEntriesAtom } from "~/components/Sidebar";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { DEFAULT_INTERACTION_MODE } from "~/types";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { partitionThreadList } from "@t3tools/client-runtime/state/thread-list";
import { getClientSettings } from "~/hooks/useSettings";
import { readDelegatedUnderParent, readProjects, readThreadShells, readVisibleThreadShells } from "~/state/entities";
import { environmentShell } from "~/state/shell";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { startComposerTurn } from "~/state/threads";
import { newMessageId } from "~/lib/utils";
import { useUiStateStore } from "~/uiStateStore";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { environmentSummaries } from "~/state/presentation";
import { type Section, SECTIONS, type ThreadInfo, type ThreadRef } from "../shared/protocol.ts";
import { threadKey } from "./list/arrange.ts";
import { aside, seenThreads } from "./list/state.ts";

const STATUS: Record<ReturnType<typeof resolveThreadListStatus>, ThreadInfo["status"]> = {
  approval: "waiting-for-you", input: "waiting-for-you", action: "waiting-for-you", request: "waiting-for-you",
  preparing: "working", working: "working", waiting: "working",
  failed: "failed", limited: "failed",
  ready: "idle", connecting: "idle", reconnecting: "idle", offline: "idle",
};

function threadInfo(thread: EnvironmentThreadShell, section: Section, { projects, devices, harnesses, local }: Names): ThreadInfo {
  const project = projects.get(`${thread.environmentId}:${thread.projectId}`), here = thread.environmentId === local;
  return {
    id: threadKey(thread), environmentId: thread.environmentId, threadId: thread.id,
    title: thread.title, link: formatThreadLink({ environmentId: thread.environmentId, threadId: thread.id }, thread.title), section, status: STATUS[resolveThreadListStatus(thread)],
    // The visit is the server's word; an older server leaves it to this window.
    unseen: hasUnseenCompletion({ ...thread, lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, useUiStateStore.getState().threadLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))]) }),
    project: project?.title ?? null, projectIcon: project?.projectIcon ?? null, group: thread.group?.name ?? null, groupId: thread.group?.id ?? null, groupIcon: thread.group?.icon ?? null, pinned: thread.pinnedAt != null,
    harness: harnesses.get(thread.environmentId)?.get(resolveThreadProviderStack(thread).at(-1)!)?.displayName ?? null, model: thread.modelSelection.model,
    device: devices.get(thread.environmentId) ?? null, branch: thread.branch, folder: here ? (thread.worktreePath ?? project?.workspaceRoot ?? null) : null, projectFolder: here ? (project?.workspaceRoot ?? null) : null,
    parent: thread.lineage.parentThreadId === null ? null : threadKey({ environmentId: thread.environmentId, id: thread.lineage.parentThreadId }), createdAt: thread.createdAt, askedAt: thread.latestUserMessageAt ?? null, activeAt: resolveThreadActivityTimestamp(thread),
  };
}
type Names = ReturnType<typeof names>;
const names = () => ({
  projects: new Map(readProjects().map((project) => [`${project.environmentId}:${project.id}`, project])),
  local: appAtomRegistry.get(localEnvironmentIdAtom),
  devices: new Map(appAtomRegistry.get(environmentSummaries.identitiesAtom).map(({ environmentId, label }) => [environmentId as string, label])),
  harnesses: appAtomRegistry.get(sidebarProviderEntriesAtom),
});

const sectionOf = (thread: EnvironmentThreadShell): Section => (thread.settledOverride === "settled" ? "settled" : thread.pinnedAt != null ? "pinned" : "active");
/** One thread, wherever the sidebar has it. */
export const infoOf = (thread: EnvironmentThreadShell) => threadInfo(thread, seenThreads()?.find(([, threads]) => threads.some((one) => one.id === thread.id && one.environmentId === thread.environmentId))?.[0] ?? sectionOf(thread), names());
/** Settled threads can be thousands; a mod gets the newest of them. */
const PER_SECTION = 1000;
/** What the sidebar shows, for a mod that arranges it: with the reader's choice of projects, and as old as its last drawing. */
export function drawnThreads(): ThreadInfo[] {
  const known = names(), seen = seenThreads() ?? partitioned(readVisibleThreadShells());
  return seen.flatMap(([section, threads]) => threads.slice(0, PER_SECTION).map((thread) => threadInfo(thread, section, known)));
}
/** T3 Code's own sections and order, asked of its store: of every project, and right also while no sidebar is drawn. */
function partitioned(threads: ReturnType<typeof readThreadShells>) {
  const found = partitionThreadList(aside({ threads, now: new Date().toISOString(), delegatedUnderParent: readDelegatedUnderParent(), workingShelfEnabled: getClientSettings().sidebarWorkingShelfEnabled }));
  return SECTIONS.map((section) => [section, found[`${section}Threads`]] as const);
}
export function listedThreads(): ThreadInfo[] {
  const known = names();
  return partitioned(readVisibleThreadShells()).flatMap(([section, threads]) => threads.slice(0, PER_SECTION).map((thread) => threadInfo(thread, section, known)));
}
/** A thread by the id a list answer uses: environmentId:threadId. */
export function threadRefOf(id: string): ThreadRef | null {
  for (const [, threads] of seenThreads() ?? []) {
    const thread = threads.find((one) => threadKey(one) === id);
    if (thread) return { environmentId: thread.environmentId, threadId: thread.id };
  }
  const thread = readVisibleThreadShells().find((one) => threadKey(one) === id);
  return thread ? { environmentId: thread.environmentId, threadId: thread.id } : null;
}
export const isThread = (environmentId: unknown, threadId: unknown) =>
  [...readVisibleThreadShells(), ...(seenThreads() ?? []).flatMap(([, threads]) => threads)].some((thread) => thread.environmentId === environmentId && thread.id === threadId);

/** For server parts. A settled thread can be of use for a while; thousands of them would travel with every change. */
const SETTLED = 200;
/**
 * Every thread that isn't archived: also those a tag hides, and those that agents started under another, which T3 Code
 * lists nowhere but which work in folders of their own. Null while this computer's threads aren't known for sure: to a
 * mod, a list without them would mean that nobody works.
 */
export function followedThreads(): ThreadInfo[] | null {
  const local = appAtomRegistry.get(localEnvironmentIdAtom);
  if (local !== null && appAtomRegistry.get(environmentShell.statusAtom(local)) !== "live") return null;
  const known = names(), shells = readThreadShells(), sections = partitioned(shells), listed = new Set(sections.flatMap(([, threads]) => threads.map(threadKey)));
  return [
    ...sections.flatMap(([section, threads]) => threads.slice(0, section === "settled" ? SETTLED : PER_SECTION).map((thread) => threadInfo(thread, section, known))),
    ...shells.filter((thread) => thread.archivedAt === null && thread.settledOverride !== "settled" && !listed.has(threadKey(thread))).slice(0, PER_SECTION).map((thread) => threadInfo(thread, "active", known)),
  ];
}

const MOST = 20_000;
/** So long the browser counts a press. One press lets out one message for each thread. */
const PRESS_MS = 5000;
const sentAt = new Map<string, number>();
/** As if the reader had written it there: with the thread's own model and rights, after what the agent is doing now. */
export async function sendTo(mod: string, { environmentId, threadId }: ThreadRef, text: unknown, isPressed: boolean): Promise<void> {
  const thread = readThreadShells().find((one) => one.environmentId === environmentId && one.id === threadId);
  if (!thread) throw new Error("There is no such thread");
  // An agent starts to work by it, so a mod writes none by itself.
  if (!isPressed) throw new Error("A message goes out only after the reader pressed something in the mod");
  if (typeof text !== "string" || text.trim() === "" || text.length > MOST) throw new Error(`A message is a text of 1 to ${MOST} characters`);
  const key = JSON.stringify([mod, environmentId, threadId]), now = performance.now();
  if (now - (sentAt.get(key) ?? -Infinity) < PRESS_MS) throw new Error("One press lets out one message for each thread. Wait a few seconds");
  sentAt.set(key, now);
  const result = await runAtomCommand(appAtomRegistry, startComposerTurn, {
    environmentId: thread.environmentId,
    input: { threadId: thread.id, message: { messageId: newMessageId(), role: "user", text, attachments: [] }, runtimeMode: thread.runtimeMode, interactionMode: DEFAULT_INTERACTION_MODE, dispatchMode: "queue" },
  }, { reportFailure: false });
  if (result._tag === "Failure") { sentAt.delete(key); throw squashAtomCommandFailure(result); }
}
