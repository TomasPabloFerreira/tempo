import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts";
import { createOrchestrationEnvironmentAtoms } from "@t3tools/client-runtime/state/orchestration";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentShell } from "./shell";

export const orchestrationEnvironment = createOrchestrationEnvironmentAtoms(connectionAtomRuntime, {
  shellState: environmentShell.stateValueAtom,
});

export const threadTitlesRead = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:thread-titles-read",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadTitles,
});

export const setBoardSettled = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:set-board-settled",
  tag: ORCHESTRATION_V2_WS_METHODS.setBoardSettled,
});

export const reviewBoard = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:review-board",
  tag: ORCHESTRATION_V2_WS_METHODS.reviewBoard,
});

export const narrateBoardNote = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:narrate-board-note",
  tag: ORCHESTRATION_V2_WS_METHODS.narrateBoardNote,
});

export const evaluateBoard = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:evaluate-board",
  tag: ORCHESTRATION_V2_WS_METHODS.evaluateBoard,
});

export const getBoardState = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:get-board-state",
  tag: ORCHESTRATION_V2_WS_METHODS.getBoardState,
});

export const saveBoardState = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:save-board-state",
  tag: ORCHESTRATION_V2_WS_METHODS.saveBoardState,
});
