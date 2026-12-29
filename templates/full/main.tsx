/** Runs in T3 Code's own page. What it imports is T3 Code's, by the names T3 Code's source uses. */
import type { T3 } from "t3-forge";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "~/components/ui/button";
import { useVisibleThreadShells } from "~/state/entities";

export default (t3: T3) => {
  function Page() {
    const threads = useVisibleThreadShells(), navigate = useNavigate(), [last] = threads;
    // T3 Code's server does the work, asked by the name of its own call.
    const start = async () => {
      if (!last) return;
      const { environmentId, projectId, modelSelection, runtimeMode, interactionMode } = last;
      const { threadId } = await t3.call("orchestration.launchThread", {
        commandId: CommandId.make(crypto.randomUUID()), projectId, title: "{title}", modelSelection, runtimeMode, interactionMode,
        workspaceStrategy: { type: "root" }, initialMessage: { text: "Say hello", attachments: [] },
      }, environmentId);
      await navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
    };
    return (
      <main className="flex h-full flex-col items-start gap-3 overflow-auto p-6 text-sm">
        <h1 className="font-medium text-base">{threads.length} threads</h1>
        <Button size="sm" disabled={!last} onClick={() => void start()}>Start one in {last?.title ? `the project of “${last.title}”` : "a project"}</Button>
      </main>
    );
  }
  t3.place("page", Page);
};
