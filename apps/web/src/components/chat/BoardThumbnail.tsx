import { T, useGT } from "gt-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { boardEditsKey, BoardEdits } from "./boardEdits";
import * as Schema from "effect/Schema";

const OptionalBoardEdits = Schema.NullOr(BoardEdits);

export function BoardThumbnail({
  environmentId,
  attachmentId,
  position: initialPosition,
  className,
}: {
  environmentId: EnvironmentId;
  attachmentId: string;
  position?: string | null | undefined;
  className: string;
}) {
  const gt = useGT();
  const [edits] = useLocalStorage(
    boardEditsKey(environmentId, attachmentId),
    null,
    OptionalBoardEdits,
  );
  const position = edits?.position ?? initialPosition;
  if (!position) {
    return (
      <span
        className={`grid aspect-square place-items-center rounded-md bg-muted text-center text-xs text-muted-foreground ${className}`}
      >
        <T>Preview unavailable</T>
      </span>
    );
  }
  const pieces = position.split("/").flatMap((rank, y) => {
    let file = 0;
    return Array.from(rank).flatMap((piece) => {
      if (/[1-8]/.test(piece)) {
        file += Number(piece);
        return [];
      }
      const x = file++;
      const side = piece === piece.toUpperCase() ? "w" : "b";
      return (
        <use
          key={x + y * 8}
          href={`${import.meta.env.BASE_URL}board/pieces.svg#${side}${piece.toUpperCase()}`}
          x={x}
          y={y}
          width="1"
          height="1"
        />
      );
    });
  });
  const darkSquare = "color-mix(in srgb, var(--primary) 78%, white)";
  const lightSquare = "color-mix(in srgb, var(--primary) 5%, white)";
  return (
    <svg
      role="img"
      aria-label={gt("Final position")}
      viewBox="0 0 8 8"
      className={`block aspect-square rounded-md ${className}`}
      style={{
        background: `conic-gradient(${darkSquare} 25%, ${lightSquare} 0 50%, ${darkSquare} 0 75%, ${lightSquare} 0) 0 0 / 25% 25%`,
      }}
    >
      {pieces}
    </svg>
  );
}
