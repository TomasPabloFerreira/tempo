import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { recentGames } from "./games.ts";

const RecentGames = Tool.make("chess_recent_games", {
  description: "Look up a player's latest public chess games on Chess.com or Lichess. Returns PGN and game links, newest first. Defaults to five games.",
  parameters: Schema.Struct({
    platform: Schema.Literals(["chess.com", "lichess"]),
    username: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{1,64}$/)),
    limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }))),
  }),
  success: Schema.Struct({ games: Schema.Array(Schema.Struct({ pgn: Schema.String, url: Schema.String })) }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false);

export const ChessToolkit = Toolkit.make(RecentGames);

export const layer = McpToolAccess.toLayer(ChessToolkit, {
  chess_recent_games: McpToolAccess.reads(({ platform, username, limit }) =>
    Effect.tryPromise({
      try: async (signal) => ({
        games: await recentGames(platform, username, limit ?? 5, AbortSignal.any([signal, AbortSignal.timeout(45_000)])),
      }),
      catch: (cause) => new OrchestratorMcpFailure({
        code: "provider_unavailable",
        message: cause instanceof Error ? cause.message : "Could not retrieve public chess games.",
      }),
    }),
  ),
});
