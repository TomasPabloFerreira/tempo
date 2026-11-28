import { Chess, DEFAULT_POSITION } from "chess.js";

export function finalBoardPosition(seed: unknown): string | null {
  if (typeof seed !== "object" || seed === null || Array.isArray(seed)) return null;
  if ("pgn" in seed) {
    if (typeof seed.pgn !== "string") return null;
    try {
      const game = new Chess();
      game.loadPgn(seed.pgn);
      return game.fen().split(" ")[0]!;
    } catch {
      return null;
    }
  }
  return "empty" in seed && seed.empty === true
    ? "8/8/8/8/8/8/8/8"
    : DEFAULT_POSITION.split(" ")[0]!;
}
