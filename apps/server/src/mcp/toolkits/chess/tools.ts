import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { analyzePosition } from "./leela.ts";
import { recentGames } from "./games.ts";

const Cursor = Schema.Struct({
  timestamp: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 253402300799999 })),
  skip: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10000 })),
});

const RecentGames = Tool.make("chess_recent_games", {
  description:
    "Look up a player's latest public chess games on Chess.com or Lichess. Returns PGN and game links, newest first. Returns up to 20 games per page. Pass nextCursor as cursor with the same player and platform for older games.",
  parameters: Schema.Struct({
    platform: Schema.Literals(["chess.com", "lichess"]),
    username: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{1,64}$/)),
    cursor: Schema.optionalKey(Cursor),
    limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))),
  }),
  success: Schema.Struct({
    nextCursor: Schema.optionalKey(Cursor),
    games: Schema.Array(Schema.Struct({ pgn: Schema.String, url: Schema.String })),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

const AnalyzePosition = Tool.make("chess_analyze_position", {
  description:
    "Analyze one FEN position with the local Leela Chess Zero engine. Returns the best move in UCI notation and the engine info line with score (from the side to move) and principal variation when available.",
  parameters: Schema.Struct({ fen: Schema.String.check(Schema.isMaxLength(128)) }),
  success: Schema.Struct({
    bestMove: Schema.NullOr(Schema.String),
    analysis: Schema.NullOr(Schema.String),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const ChessToolkit = Toolkit.make(RecentGames, AnalyzePosition);

export const layer = McpToolAccess.toLayer(ChessToolkit, {
  chess_analyze_position: McpToolAccess.reads(({ fen }) =>
    analyzePosition(fen).pipe(
      Effect.mapError(
        (message) => new OrchestratorMcpFailure({ code: "provider_unavailable", message }),
      ),
    ),
  ),
  chess_recent_games: McpToolAccess.reads(({ platform, username, limit, cursor }) =>
    Effect.tryPromise({
      try: (signal) =>
        recentGames(
          platform,
          username,
          limit ?? 20,
          AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
          cursor,
        ),
      catch: (cause) =>
        new OrchestratorMcpFailure({
          code: "provider_unavailable",
          message:
            cause instanceof Error ? cause.message : "Could not retrieve public chess games.",
        }),
    }),
  ),
});
