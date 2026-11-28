import * as HostProcess from "@t3tools/shared/HostProcess";
import { SpawnExecutableResolution } from "@t3tools/shared/shell";
import { Chess } from "chess.js";
import * as Effect from "effect/Effect";
import * as NodeChildProcess from "node:child_process";
import * as NodeReadline from "node:readline";

export const resolveLeela = Effect.fn("chess.resolveLeela")(function* () {
  const resolve = yield* SpawnExecutableResolution;
  const platform = yield* HostProcess.Platform;
  const environment = yield* HostProcess.Environment;
  return yield* Effect.promise(async () => resolve("lc0", platform, environment));
});

type Variation = { kind: "cp" | "mate"; score: number; moves: string };

function variation(fen: string, info: string): Variation | null {
  const score = /\bscore (cp|mate) (-?\d+)\b/.exec(info);
  const pv = /\bpv (.+)$/.exec(info);
  if (!score || !pv) return null;
  const board = new Chess(fen);
  const whiteScore = Number(score[2]) * (board.turn() === "w" ? 1 : -1);
  const moves: string[] = [];
  for (const move of pv[1]!.trim().split(/\s+/).slice(0, 8)) {
    const number = board.moveNumber();
    const prefix = board.turn() === "w" ? number + ". " : moves.length === 0 ? number + "... " : "";
    try {
      moves.push(prefix + board.move(move).san);
    } catch {
      break;
    }
  }
  return moves.length
    ? { kind: score[1] === "cp" ? "cp" : "mate", score: whiteScore, moves: moves.join(" ") }
    : null;
}

type PositionResult = { bestMove: string | null; analysis: string | null; lines: Variation[] };
type Search = { fen: string; command: string };

const searchPositions = Effect.fn("chess.searchPositions")(function* (
  positions: Search[],
  nodes: number,
  multiPV: number,
) {
  const executable = yield* resolveLeela();
  return yield* Effect.tryPromise({
    try: async (signal) => {
      if (!executable)
        throw new Error(
          "Lc0 is missing from the Tempo server PATH. Install Leela Chess Zero from https://lczero.org/play/download/.",
        );
      return new Promise<PositionResult[]>((resolve, reject) => {
        const child = NodeChildProcess.spawn(executable, [], {
          stdio: ["pipe", "pipe", "ignore"],
          windowsHide: true,
          signal,
          killSignal: "SIGKILL",
        });
        const results: PositionResult[] = [];
        const variations = new Map<number, string>();
        let analysis: string | null = null;
        let timer: ReturnType<typeof setTimeout>;
        function fail(cause: Error) {
          clearTimeout(timer);
          child.kill("SIGKILL");
          reject(cause);
        }
        function armTimeout() {
          clearTimeout(timer);
          timer = setTimeout(() => fail(new Error("Lc0 timed out analyzing a position.")), 45000);
        }
        function next() {
          const search = positions[results.length];
          if (!search) {
            clearTimeout(timer);
            child.stdin.end("quit\n");
            resolve(results);
            return;
          }
          variations.clear();
          analysis = null;
          armTimeout();
          child.stdin.write(search.command + "\ngo nodes " + nodes + "\n");
        }
        child.once("error", fail);
        child.stdin.once("error", fail);
        child.once("close", () => {
          clearTimeout(timer);
          reject(
            new Error(
              "Lc0 stopped before returning a move. Check its network weights and backend.",
            ),
          );
        });
        NodeReadline.createInterface({ input: child.stdout }).on("line", (line) => {
          if (line === "uciok")
            child.stdin.write(`setoption name MultiPV value ${multiPV}\nisready\n`);
          else if (line === "readyok") next();
          else if (/^info .*\bscore (cp|mate) /.test(line)) {
            const rank = Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1);
            if (rank === 1) analysis = line;
            if (rank >= 1 && rank <= multiPV && line.includes(" pv ")) variations.set(rank, line);
          } else if (line.startsWith("bestmove ")) {
            const move = line.split(/\s+/)[1];
            const position = positions[results.length];
            if (!position) return;
            results.push({
              bestMove: !move || move === "0000" || move === "(none)" ? null : move,
              analysis,
              lines: Array.from(variations)
                .sort(([a], [b]) => a - b)
                .flatMap(([, info]) => variation(position.fen, info) ?? []),
            });
            next();
          }
        });
        armTimeout();
        child.stdin.write("uci\n");
      });
    },
    catch: (cause) => (cause instanceof Error ? cause.message : "Lc0 analysis failed."),
  });
});

export const analyzePosition = Effect.fn("chess.analyzePosition")(function* (
  fen: string,
  multiPV = 1,
) {
  const position = yield* Effect.try({
    try: () => new Chess(fen).fen(),
    catch: () => "Invalid FEN.",
  });
  const results = yield* searchPositions(
    [{ fen: position, command: "position fen " + position }],
    800,
    multiPV,
  );
  return results[0]!;
});

export const analyzeGame = Effect.fn("chess.analyzeGame")(function* (pgn: string, nodes = 200) {
  const game = yield* Effect.try({
    try: () => {
      const board = new Chess();
      board.loadPgn(pgn);
      return board;
    },
    catch: () => "Invalid PGN.",
  });
  const moves = game.history({ verbose: true });
  if (!moves.length || moves.length > 1024)
    return yield* Effect.fail("Expected a game with 1 to 1024 plies.");
  const headers = game.getHeaders();
  const searchNodes = Number(headers.TempoRequestedNodes ?? nodes);
  if (!Number.isInteger(searchNodes) || searchNodes < 100 || searchNodes > 1600)
    return yield* Effect.fail("Invalid TempoRequestedNodes header.");
  const reviewedPlies = Number(headers.TempoReviewedPlies ?? 0);
  if (!Number.isInteger(reviewedPlies) || reviewedPlies < 0 || reviewedPlies > moves.length)
    return yield* Effect.fail("Invalid TempoReviewedPlies header.");
  const root = moves[0]!.before;
  let command = "position fen " + root;
  const positions: Search[] = [];
  for (const [i, move] of moves.entries()) {
    if (i >= reviewedPlies) positions.push({ fen: move.before, command });
    command += (i === 0 ? " moves " : " ") + move.lan;
  }
  const terminal = game.isCheckmate()
    ? { mate: 0, winner: game.turn() === "w" ? "black" : "white" }
    : game.isDraw()
      ? { cp: 0 }
      : null;
  if (!terminal && reviewedPlies < moves.length) positions.push({ fen: game.fen(), command });
  const results = positions.length ? yield* searchPositions(positions, searchNodes, 1) : [];
  const scores = results.map((result, i) => {
    const match = /\bscore (cp|mate) (-?\d+)/.exec(result.analysis ?? "");
    if (!match) return null;
    const score = Number(match[2]) * (positions[i]!.fen.split(" ")[1] === "w" ? 1 : -1);
    return match[1] === "mate" ? { mate: score } : { cp: score };
  });
  const review = new Chess(root);
  for (const [key, value] of Object.entries(game.getHeaders()))
    if (value && key !== "TempoReviewedPlies" && key !== "TempoRequestedNodes")
      review.setHeader(key, value);
  review.setHeader("TempoAnalysis", "Leela");
  review.setHeader("TempoAnalysisNodes", String(searchNodes));
  const comments = new Map(game.getComments().map(({ fen, comment }) => [fen, comment]));
  function annotate(score: { cp?: number; mate?: number } | null) {
    const original = (comments.get(review.fen()) ?? "").replace(/\[%eval[^\]]*\]/g, "").trim();
    const evaluation =
      score?.cp !== undefined
        ? (score.cp / 100).toFixed(2)
        : score?.mate !== undefined
          ? "#" + score.mate
          : null;
    const comment = [original, evaluation && `[%eval ${evaluation}]`].filter(Boolean).join(" ");
    if (comment) review.setComment(comment);
  }
  function keepComment() {
    const comment = comments.get(review.fen());
    if (comment) review.setComment(comment);
  }
  if (reviewedPlies) keepComment();
  else annotate(scores[0] ?? null);
  for (const [i, move] of moves.entries()) {
    review.move(move.san);
    if (i < reviewedPlies) keepComment();
    else annotate(scores[i - reviewedPlies + 1] ?? (i === moves.length - 1 ? terminal : null));
  }
  return {
    annotatedPgn: review.pgn(),
    nodes: searchNodes,
    initial: scores[0] ?? null,
    moves: moves.slice(reviewedPlies).map((move, i) => ({
      ply: reviewedPlies + i + 1,
      played: move.san,
      best: results[i]!.bestMove,
      continuation: results[i]!.lines[0]?.moves ?? null,
      after: scores[i + 1] ?? (reviewedPlies + i === moves.length - 1 ? terminal : null),
    })),
  };
});
