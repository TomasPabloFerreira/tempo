export type ChessPlatform = "chess.com" | "lichess";

export interface PublicGame {
  url: string;
  pgn: string;
}

const userAgent = "Tempo/1.0 (+https://github.com/TomasPabloFerreira/tempo)";

async function request(url: URL, accept: string, signal: AbortSignal) {
  const response = await fetch(url, {
    headers: { Accept: accept, "User-Agent": userAgent },
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    const message = response.status === 429
      ? "Rate limit reached. Try again after at least one minute."
      : `The chess service returned HTTP ${response.status} for ${url.pathname}.`;
    throw new Error(message);
  }
  return response;
}

export async function recentGames(
  platform: ChessPlatform,
  username: string,
  limit: number,
  signal: AbortSignal,
): Promise<PublicGame[]> {
  if (!/^[a-z0-9_-]{1,64}$/i.test(username) || !Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new Error("Provide a username and a limit from 1 to 10.");
  }
  if (platform === "lichess") {
    const url = new URL(`https://lichess.org/api/games/user/${username}`);
    url.search = new URLSearchParams({ max: String(limit), pgnInJson: "true", clocks: "true", opening: "true" }).toString();
    const body = await (await request(url, "application/x-ndjson", signal)).text();
    return body.split(/\r?\n/).filter((line) => line.trim()).slice(0, limit).map((line) => {
      const game = JSON.parse(line);
      if (typeof game.pgn !== "string" || typeof game.id !== "string") throw new Error("Invalid Lichess game.");
      return { url: `https://lichess.org/${game.id}`, pgn: game.pgn };
    });
  }
  const base = `https://api.chess.com/pub/player/${username.toLowerCase()}/games/`;
  const indexResponse = await request(new URL(base + "archives"), "application/json", signal);
  const index = JSON.parse(await indexResponse.text());
  const months: string[] = index.archives.map((archive: string) => {
    const month = new URL(archive).pathname.match(/\/(\d{4}\/\d{2})$/)?.[1];
    if (!month) throw new Error("Invalid Chess.com archive.");
    return month;
  });
  const games: PublicGame[] = [];
  for (const month of months.sort().reverse()) {
    const response = await request(new URL(base + month), "application/json", signal);
    const archive = JSON.parse(await response.text());
    const entries: Array<PublicGame & { end_time: number }> = archive.games;
    for (const game of entries.sort((a, b) => b.end_time - a.end_time)) {
      if (typeof game.pgn !== "string" || typeof game.url !== "string") continue;
      games.push({ url: game.url, pgn: game.pgn });
      if (games.length === limit) return games;
    }
  }
  return games;
}
