import { T, useGT } from "gt-react";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { AuthOrchestrationOperateScope, type EnvironmentId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useState } from "react";
import { LayoutGrid, Table2 } from "lucide-react";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { BoardThumbnail } from "../components/chat/BoardThumbnail";
import { openChessBoard } from "../components/chat/openChessBoard";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { SidebarInset } from "../components/ui/sidebar";
import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "../workspaceTitlebar";
import { useConnectedEnvironmentIds, useEnvironment } from "../state/environments";
import { useAtomCommand } from "../state/use-atom-command";
import { useEnvironmentScope } from "../state/session";
import { orchestrationEnvironment, setBoardSettled } from "../state/orchestration";
import { useEnvironmentQuery } from "../state/query";
import { buildThreadRouteParams } from "../threadRoutes";

const BoardView = Schema.Literals(["grid", "table"]);
type BoardView = typeof BoardView.Type;

function EnvironmentBoards({
  environmentId,
  showLabel,
  view,
}: {
  environmentId: EnvironmentId;
  showLabel: boolean;
  view: BoardView;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const environment = useEnvironment(environmentId);
  const query = useEnvironmentQuery(orchestrationEnvironment.boards({ environmentId, input: {} }));
  type Board = NonNullable<typeof query.data>[number];
  const canSettle = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const update = useAtomCommand(setBoardSettled);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const toggleSettled = async (board: Board) => {
    setPending(board.attachmentId);
    setError("");
    const result = await update({
      environmentId,
      input: {
        threadId: board.threadId,
        attachmentId: board.attachmentId,
        settled: !board.settled,
      },
    });
    if (result._tag === "Failure") setError(gt("Could not update board status."));
    else query.refresh();
    setPending(null);
  };
  const statusButton = (board: Board) =>
    canSettle && (
      <button
        type="button"
        disabled={pending !== null || query.isPending}
        onClick={() => void toggleSettled(board)}
        className="relative z-[1] h-7 shrink-0 rounded-md border bg-background px-2.5 text-xs font-medium text-muted-foreground shadow-xs/5 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      >
        {board.settled ? gt("Un-settle") : gt("Settle")}
      </button>
    );
  const open = (board: Board) => {
    const ref = scopeThreadRef(environmentId, board.threadId);
    openChessBoard(ref, board);
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };
  const date = (board: Board) => (
    <time
      dateTime={board.updatedAt}
      className="truncate text-xs tabular-nums text-muted-foreground"
    >
      {new Date(board.updatedAt).toLocaleString(undefined, {
        dateStyle: "short",
        timeStyle: "short",
      })}
    </time>
  );
  const collection = (boards: readonly Board[]) =>
    view === "grid" ? (
      <ul className="grid grid-cols-1 gap-4 @min-[25rem]:grid-cols-2 @min-[38rem]:grid-cols-3 @min-[51rem]:grid-cols-4 @min-[64rem]:grid-cols-5">
        {boards.map((board) => (
          <li
            key={board.attachmentId}
            className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-xs/5 transition-colors hover:border-foreground/20 has-focus-visible:border-ring"
          >
            <div className="bg-muted/40 p-2.5 pb-0">
              <BoardThumbnail
                environmentId={environmentId}
                attachmentId={board.attachmentId}
                position={board.boardPosition}
                className="w-full shadow-sm ring-1 ring-black/10 dark:ring-white/10"
              />
            </div>
            <div className="flex flex-1 flex-col gap-1 px-3 pt-3 pb-2">
              <button
                type="button"
                onClick={() => open(board)}

                className="line-clamp-2 min-h-[2lh] text-left text-sm font-semibold leading-snug text-foreground outline-none after:absolute after:inset-0 after:rounded-xl"
              >
                {board.title}
              </button>
              <span className="truncate text-xs text-muted-foreground">{board.threadTitle}</span>
            </div>
            <div className="mt-auto flex h-11 items-center justify-between gap-2 border-t px-3">
              {date(board)}
              {statusButton(board)}
            </div>
          </li>
        ))}
      </ul>
    ) : (
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              {[gt("Final position"), gt("Board"), gt("Chat"), gt("Date"), gt("Status")].map(
                (label) => (
                  <th key={label} scope="col" className="px-3 py-2 font-medium">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y">
            {boards.map((board) => (
              <tr key={board.attachmentId} className="relative hover:bg-muted">
                <td className="w-24 px-3 py-2">
                  <BoardThumbnail
                    environmentId={environmentId}
                    attachmentId={board.attachmentId}
                    position={board.boardPosition}
                    className="w-16"
                  />
                </td>
                <td className="px-3 py-2 font-medium">
                  <button
                    type="button"
                    onClick={() => open(board)}
                    className="text-left after:absolute after:inset-0"
                  >
                    {board.title}
                  </button>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{board.threadTitle}</td>
                <td className="px-3 py-2">{date(board)}</td>
                <td className="px-3 py-2">{statusButton(board)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  const active = query.data?.filter((board) => !board.settled) ?? [];
  const settled = query.data?.filter((board) => board.settled) ?? [];
  return (
    <section className="@container space-y-4">
      {showLabel && <h2 className="text-sm font-medium">{environment?.label ?? environmentId}</h2>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {query.error ? (
        <p role="alert">{query.error}</p>
      ) : !query.data ? (
        <p className="text-sm text-muted-foreground">
          <T>Loading boards…</T>
        </p>
      ) : (
        <>
          {active.length ? (
            collection(active)
          ) : (
            <p className="text-sm text-muted-foreground">
              <T>No active boards.</T>
            </p>
          )}
          <details className="space-y-3 border-t pt-4">
            <summary className="w-fit cursor-pointer rounded-sm text-sm font-medium">
              <T>Settled</T> <span className="text-muted-foreground">{settled.length}</span>
            </summary>
            {settled.length ? (
              collection(settled)
            ) : (
              <p className="text-sm text-muted-foreground">
                <T>No settled boards yet.</T>
              </p>
            )}
          </details>
        </>
      )}
    </section>
  );
}

function BoardsPage() {
  const gt = useGT();
  const ids = useConnectedEnvironmentIds();
  const [view, setView] = useLocalStorage("tempo:boards:view", "grid", BoardView);
  return (
    <SidebarInset className="h-dvh min-h-0 [&_button:enabled]:cursor-pointer">
      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both",
          COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
          isElectron && "wco:pr-(--workspace-native-controls-inset)",
        )}
      >
        <div className="mx-auto w-full max-w-[96rem] px-4 sm:px-6">
          <WorkspacePageHeader
            electron={isElectron}
            className="sticky top-0 z-10 border-b bg-background px-0!"
          >
            <h1 className="flex-1 text-sm font-medium">
              <T>Boards</T>
            </h1>
            <div
              role="group"
              aria-label={gt("Board view")}
              className="flex gap-0.5 rounded-md border p-0.5"
            >
              {(["grid", "table"] as const).map((mode) => {
                const label = mode === "grid" ? gt("Grid") : gt("Table");
                const Icon = mode === "grid" ? LayoutGrid : Table2;
                return (
                  <SharedTooltipTrigger
                    key={mode}
                    label={label}
                    render={
                      <button
                        type="button"
                        aria-label={label}
                        aria-pressed={view === mode}
                        onClick={() => setView(mode)}
                        className="rounded px-2 py-1 text-muted-foreground hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
                      />
                    }
                  >
                    <Icon className="size-4" />
                  </SharedTooltipTrigger>
                );
              })}
            </div>
          </WorkspacePageHeader>
          <div className="space-y-6 py-4 sm:py-6">
            {ids.length === 0 && (
              <p className="text-sm text-muted-foreground">
                <T>Connecting to Tempo…</T>
              </p>
            )}
            {ids.map((id) => (
              <EnvironmentBoards
                key={id}
                environmentId={id}
                showLabel={ids.length > 1}
                view={view}
              />
            ))}
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/boards")({ component: BoardsPage });
