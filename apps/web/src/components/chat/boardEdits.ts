import * as Schema from "effect/Schema";
import type { EnvironmentId } from "@t3tools/contracts";

export const BoardEdits = Schema.Struct({ seed: Schema.String, position: Schema.String });

export function boardEditsKey(environmentId: EnvironmentId, attachmentId: string) {
  return `tempo:board-edits:${environmentId}:${attachmentId}`;
}

const pendingWrites = new Map<string, Promise<void>>();

export function pendingBoardWrite(threadKey: string) {
  return pendingWrites.get(threadKey);
}

export function queueBoardWrite(threadKey: string, write: () => Promise<void>) {
  const next = (pendingWrites.get(threadKey) ?? Promise.resolve()).catch(() => {}).then(write);
  pendingWrites.set(threadKey, next);
  void next
    .finally(() => {
      if (pendingWrites.get(threadKey) === next) pendingWrites.delete(threadKey);
    })
    .catch(() => {});
  return next;
}
