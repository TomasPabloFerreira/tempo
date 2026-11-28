import { ChessReviewMarks } from "@t3tools/contracts";
import { Chess } from "chess.js";
import * as Schema from "effect/Schema";

const gameState = Schema.Struct({
  root: Schema.String,
  line: Schema.Array(Schema.String).check(Schema.isMaxLength(4096)),
  players: Schema.String.check(Schema.isMaxLength(1024)),
  opening: Schema.String.check(Schema.isMaxLength(1024)),
  review: Schema.optionalKey(
    Schema.Struct({
      reviewedGame: Schema.Boolean,
      nodes: Schema.optionalKey(Schema.Int),
      requestId: Schema.optionalKey(Schema.String),
      entries: Schema.Array(
        Schema.Struct({
          note: Schema.String,
          marks: Schema.optionalKey(ChessReviewMarks),
          score: Schema.NullOr(
            Schema.Struct({ kind: Schema.Literals(["mate", "cp"]), score: Schema.Int }),
          ),
        }),
      ),
    }),
  ),
  userPlies: Schema.optionalKey(Schema.Array(Schema.Int)),
});
const setupState = Schema.Struct({
  empty: Schema.Literal(true),
  setup: Schema.Record(
    Schema.String.check(Schema.isPattern(/^[a-h][1-8]$/)),
    Schema.String.check(Schema.isPattern(/^[wb][KQRBNP]$/)),
  ),
  turn: Schema.Literals(["w", "b"]),
});
const decode = Schema.decodeUnknownSync(Schema.Union([gameState, setupState]));

export function describeBoard(
  seed: string,
  visiblePly: number,
  original: { pgn?: string } | undefined,
) {
  const state = decode(JSON.parse(Buffer.from(seed, "base64").toString("utf8")));
  if ("empty" in state) {
    const ranks = Array.from({ length: 8 }, (_, rank) =>
      Array.from("abcdefgh", (file) => {
        const piece = state.setup[file + (8 - rank)];
        return !piece ? "1" : piece[0] === "w" ? piece[1] : piece[1]!.toLowerCase();
      })
        .join("")
        .replace(/1+/g, (empty) => String(empty.length)),
    );
    const finalPosition = ranks.join("/");
    return {
      ...state,
      visiblePly: 0,
      visibleFen: finalPosition + " " + state.turn + " - - 0 1",
      finalPosition,
    };
  }
  if (visiblePly > state.line.length) throw new Error("Invalid board cursor");
  const game = new Chess(state.root);
  let visibleFen = game.fen();
  state.line.forEach((san, index) => {
    game.move(san, { strict: true });
    if (index + 1 === visiblePly) visibleFen = game.fen();
  });
  let userPlies = state.userPlies;
  if (!userPlies) {
    const base = new Chess();
    if (original?.pgn) base.loadPgn(original.pgn);
    const initial = base.history();
    const divergence = state.line.findIndex((san, index) => san !== initial[index]);
    userPlies =
      divergence < 0 ? [] : state.line.slice(divergence).map((_, index) => divergence + index + 1);
  }
  if (userPlies.some((ply) => ply < 1 || ply > state.line.length))
    throw new Error("Invalid move attribution");
  return { ...state, userPlies, visiblePly, visibleFen, finalPosition: game.fen().split(" ")[0]! };
}

export function prepareBoardReview(
  root: string,
  line: readonly string[],
  saved: string | undefined,
  nodes: number,
) {
  const game = new Chess(root);
  game.setHeader("TempoRequestedNodes", String(nodes));
  const state: typeof gameState.Type | undefined = saved ? JSON.parse(saved) : undefined;
  const entries =
    state?.root === root && state.review?.reviewedGame && (state.review.nodes ?? 200) === nodes
      ? state.review.entries
      : [];
  let reviewedPlies = 0;
  while (
    reviewedPlies + 1 < entries.length &&
    reviewedPlies < line.length &&
    state?.line[reviewedPlies] === line[reviewedPlies]
  ) {
    reviewedPlies++;
  }
  function keepScore(ply: number) {
    const score = entries[ply]?.score;
    if (score)
      game.setComment(
        `[%eval ${score.kind === "mate" ? "#" + score.score : (score.score / 100).toFixed(2)}]`,
      );
  }
  if (reviewedPlies) {
    game.setHeader("TempoReviewedPlies", String(reviewedPlies));
    keepScore(0);
  }
  for (const [index, san] of line.entries()) {
    game.move(san, { strict: true });
    if (index < reviewedPlies) keepScore(index + 1);
  }
  const priorNotes = entries
    .slice(1, reviewedPlies + 1)
    .flatMap((entry, i) =>
      entry.note
        ? [{ ply: i + 1, text: entry.note, ...(entry.marks && { marks: entry.marks }) }]
        : [],
    );
  if (reviewedPlies === line.length) {
    game.removeHeader("TempoReviewedPlies");
    game.removeHeader("TempoRequestedNodes");
    game.setHeader("TempoAnalysisNodes", String(nodes));
    game.setHeader("TempoAnalysis", "Leela");
  }
  return { pgn: game.pgn(), reviewedPlies, priorNotes };
}
