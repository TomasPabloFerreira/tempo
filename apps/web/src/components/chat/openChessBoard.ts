import type { ScopedThreadRef } from "@t3tools/contracts";
import { htmlRenderFileName } from "@t3tools/shared/htmlRender";
import { useRightPanelStore } from "../../rightPanelStore";

export function openChessBoard(
  threadRef: ScopedThreadRef,
  board: { readonly attachmentId: string; readonly title: string; readonly boardBytes: number },
) {
  useRightPanelStore.getState().openAttachment(threadRef, {
    type: "file",
    id: board.attachmentId,
    name: htmlRenderFileName(board.title),
    mimeType: "text/html",
    sizeBytes: board.boardBytes,
    htmlRender: true,
    chessBoard: true,
  });
}
