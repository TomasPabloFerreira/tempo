import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { analyzeGame, analyzePosition } from "./leela.ts";
import { gameReviewNoteGuidance } from "./gameReviewNotes.ts";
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

const GameScore = Schema.NullOr(
  Schema.Union([
    Schema.Struct({ cp: Schema.Int }),
    Schema.Struct({ mate: Schema.Int, winner: Schema.optionalKey(Schema.String) }),
  ]),
);

const AnalyzeGame = Tool.make("chess_analyze_game", {
  description: `Analiza el PGN con Leela Chess Zero. Si incluye TempoReviewedPlies, conserva esa cabecera al invocar la herramienta: devuelve solo las jugadas pendientes con su índice absoluto y la evaluación inicial del tramo nuevo. annotatedPgn conserva la partida completa. Para cada media jugada devuelve la jugada realizada (SAN), la mejor opción previa (UCI), su continuación y la evaluación posterior desde la perspectiva de las blancas, en centipeones o mate. Un valor null indica que falta la evaluación. ${gameReviewNoteGuidance} Al crear un tablero con html_render, conserva annotatedPgn en chessBoard.pgn y pasa las notas en chessBoard.notes. Por defecto se usan 200 nodos por posición.`,
  parameters: Schema.Struct({
    pgn: Schema.String.check(Schema.isMaxLength(256 * 1024)),
    nodes: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 1600 }))),
  }),
  success: Schema.Struct({
    annotatedPgn: Schema.String,
    nodes: Schema.Int,
    initial: GameScore,
    moves: Schema.Array(
      Schema.Struct({
        ply: Schema.Int,
        played: Schema.String,
        best: Schema.NullOr(Schema.String),
        continuation: Schema.NullOr(Schema.String),
        after: GameScore,
      }),
    ),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const ChessToolkit = Toolkit.make(RecentGames, AnalyzePosition, AnalyzeGame);

export const layer = McpToolAccess.toLayer(ChessToolkit, {
  chess_analyze_game: McpToolAccess.reads(({ pgn, nodes }) =>
    analyzeGame(pgn, nodes).pipe(
      Effect.mapError(
        (message) => new OrchestratorMcpFailure({ code: "provider_unavailable", message }),
      ),
    ),
  ),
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
