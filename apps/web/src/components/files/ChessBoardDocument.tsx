import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { chessBoardPage, injectHtmlRenderBootstrap } from "@t3tools/shared/htmlRender";
import { useGT, useLocale } from "gt-react";
import { useRef, useState } from "react";

import { boardEditsKey, BoardEdits, pendingBoardWrite, queueBoardWrite } from "../chat/boardEdits";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  dispatchLocalStorageChange,
} from "../../hooks/useLocalStorage";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useServerConfigs } from "../../state/entities";
import {
  evaluateBoard,
  reviewBoard,
  getBoardState,
  orchestrationEnvironment,
  saveBoardState,
} from "../../state/orchestration";
import { useEnvironmentQueryRefresh } from "../../state/query";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSidebar } from "../ui/sidebar";
import { HtmlRenderDocument } from "./BrowserDocumentFrame";
import { FileSurfaceLoading } from "./fileSurfaceChrome";

export function ChessBoardDocument(props: {
  attachmentId: string;
  src: string;
  title: string;
  threadRef: ScopedThreadRef;
}) {
  const gt = useGT();
  const uiLocale = useLocale();
  const { isMobile, setOpen, setOpenMobile } = useSidebar();
  const { src, attachmentId, threadRef } = props;
  const { environmentId, threadId } = threadRef;
  const threadKey = scopedThreadKey(threadRef);
  const legacyKey = boardEditsKey(environmentId, attachmentId);
  const canSave = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const readState = useStableCallback(useAtomCommand(getBoardState));
  const requestReview = useAtomCommand(reviewBoard, { reportFailure: false });
  const evaluate = useAtomCommand(evaluateBoard, { reportFailure: false });
  const leelaInstalled = useServerConfigs().get(environmentId)?.leelaInstalled;
  const writeState = useAtomCommand(saveBoardState, { reportFailure: false });
  const { refresh } = useEnvironmentQueryRefresh(
    orchestrationEnvironment.boards({ environmentId, input: {} }),
  );
  const [preview, setPreview] = useState<{ source: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const revision = useRef(0);
  const lastPosition = useRef("");
  const legacySeed = useRef<string | null>(null);

  const save = (seed: string, visiblePly: number) => {
    void queueBoardWrite(threadKey, async () => {
      const result = await writeState({
        environmentId,
        input: { threadId, attachmentId, revision: revision.current, seed, visiblePly },
      });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      revision.current = result.value.revision;
      if (lastPosition.current !== result.value.position) {
        lastPosition.current = result.value.position;
        refresh();
      }
      if (
        legacySeed.current &&
        getLocalStorageItem(legacyKey, BoardEdits)?.seed === legacySeed.current
      ) {
        removeLocalStorageItem(legacyKey);
        dispatchLocalStorageChange(legacyKey);
        legacySeed.current = null;
      }
      setError("");
    }).catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : gt("Could not save the board.")),
    );
  };

  const mountPreview = useStableCallback((container: HTMLDivElement | null) => {
    if (!container) return;
    if (isMobile) setOpenMobile(false);
    else setOpen(false);
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function read(url: string) {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error("Board unavailable");
      return response.text();
    }
    async function load() {
      await pendingBoardWrite(threadKey)?.catch(() => {});
      const [saved, remote] = await Promise.all([
        read(src),
        readState(
          { environmentId, input: { threadId, attachmentId } },
          { signal: controller.signal },
        ),
      ]);
      if (remote._tag === "Failure") throw squashAtomCommandFailure(remote);
      const original =
        /<script id="initial" type="application\/json">"([A-Za-z0-9+/=]+)"<\/script>/.exec(
          saved,
        )?.[1];
      if (!original) throw new Error("Could not read the board.");
      const base = import.meta.env.BASE_URL + "board/";
      const [page, style, script] = await Promise.all([
        read(base + "index.html"),
        read(base + "board.css"),
        read(base + "board.js"),
      ]);
      if (controller.signal.aborted) return;
      revision.current = remote.value?.revision ?? 0;
      legacySeed.current = remote.value
        ? null
        : (getLocalStorageItem(legacyKey, BoardEdits)?.seed ?? null);
      const seed = remote.value?.seed ?? legacySeed.current ?? original;
      const html = injectHtmlRenderBootstrap(chessBoardPage(page, style, script, seed));
      objectUrl = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      setPreview({ source: src, url: objectUrl });
    }
    void load().catch(() => {
      if (!controller.signal.aborted) {
        setError("");
        setPreview({ source: src, url: src });
      }
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  });
  return (
    <div
      key={JSON.stringify([threadKey, attachmentId, src])}
      className="contents"
      ref={mountPreview}
    >
      {preview?.source !== src ? (
        <FileSurfaceLoading />
      ) : (
        <>
          {preview.url === src && (
            <p role="status" className="px-3 py-1 text-sm text-destructive">
              {gt("Board sync is unavailable. Showing the original attachment.")}
            </p>
          )}
          {error && (
            <p role="status" className="px-3 py-1 text-sm text-destructive">
              {error}
            </p>
          )}
          <HtmlRenderDocument
            key={preview.url}
            src={preview.url}
            title={props.title}
            threadRef={threadRef}
            boardReplay={preview.url !== src}
            onBoardEvaluate={
              preview.url === src
                ? undefined
                : async (fen, signal) => {
                    if (leelaInstalled === false) return "missing";
                    const result = await evaluate({ environmentId, input: { fen } }, { signal });
                    return result._tag === "Success" ? result.value : "unavailable";
                  }
            }
            onBoardReview={
              preview.url === src || !canSave
                ? undefined
                : async (input) => {
                    if (input.start) await pendingBoardWrite(threadKey);
                    const result = await requestReview({
                      environmentId,
                      input: {
                        ...input,
                        threadId,
                        attachmentId,
                        ...(input.start ? { uiLocale } : {}),
                      },
                    });
                    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
                    return result.value;
                  }
            }
            onBoardSave={preview.url !== src && canSave ? save : undefined}
            className="min-h-0 w-full flex-1"
          />
        </>
      )}
    </div>
  );
}
