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

export const analyzePosition = Effect.fn("chess.analyzePosition")(function* (
  fen: string,
  multiPV = 1,
) {
  const executable = yield* resolveLeela();
  return yield* Effect.tryPromise({
    try: async (signal) => {
      if (!executable)
        throw new Error(
          "Lc0 is missing from the Tempo server PATH. Install Leela Chess Zero from https://lczero.org/play/download/.",
        );
      const position = new Chess(fen).fen();
      return new Promise<{ bestMove: string | null; analysis: string | null; lines: Variation[] }>(
        (resolve, reject) => {
          const child = NodeChildProcess.spawn(executable, [], {
            stdio: ["pipe", "pipe", "ignore"],
            windowsHide: true,
            signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
            killSignal: "SIGKILL",
          });
          const variations = new Map<number, string>();
          let analysis: string | null = null;
          child.once("error", reject);
          child.stdin.once("error", reject);
          child.once("close", () =>
            reject(
              new Error(
                "Lc0 stopped before returning a move. Check its network weights and backend.",
              ),
            ),
          );
          NodeReadline.createInterface({ input: child.stdout }).on("line", (line) => {
            if (line === "uciok")
              child.stdin.write(`setoption name MultiPV value ${multiPV}\nisready\n`);
            else if (line === "readyok")
              child.stdin.write(`position fen ${position}\ngo nodes 800\n`);
            else if (/^info .*\bscore (cp|mate) /.test(line)) {
              const rank = Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1);
              if (rank === 1) analysis = line;
              if (rank >= 1 && rank <= multiPV && line.includes(" pv ")) variations.set(rank, line);
            } else if (line.startsWith("bestmove ")) {
              const move = line.split(/\s+/)[1];
              resolve({
                bestMove: !move || move === "0000" || move === "(none)" ? null : move,
                analysis,
                lines: Array.from(variations)
                  .sort(([a], [b]) => a - b)
                  .flatMap(([, info]) => variation(position, info) ?? []),
              });
              child.stdin.end("quit\n");
            }
          });
          child.stdin.write("uci\n");
        },
      );
    },
    catch: (cause) => (cause instanceof Error ? cause.message : "Lc0 analysis failed."),
  });
});
