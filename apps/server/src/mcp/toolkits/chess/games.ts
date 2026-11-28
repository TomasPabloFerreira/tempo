export type ChessPlatform = "chess.com" | "lichess";

export interface GameCursor {
  timestamp: number;
  skip: number;
}

interface TimedGame {
  timestamp: number;
  url: string;
  pgn: string;
}

interface PublicGame {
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
  cursor?: GameCursor,
): Promise<{ games: PublicGame[]; nextCursor?: GameCursor }> {
  if (!/^[a-z0-9_-]{1,64}$/i.test(username) || !Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new Error("Provide a username and a limit from 1 to 20.");
  }
  const games: PublicGame[] = [];
  let boundary = cursor?.timestamp;
  let consumed = cursor?.skip ?? 0;
  let skip = consumed;
  function append(game: TimedGame): GameCursor | undefined {
    if (cursor && game.timestamp > cursor.timestamp) return;
    if (cursor && game.timestamp === cursor.timestamp && skip > 0) {
      skip--;
      return;
    }
    if (games.length === limit) return { timestamp: boundary!, skip: consumed };
    if (boundary !== game.timestamp) consumed = 0;
    boundary = game.timestamp;
    consumed++;
    games.push({ url: game.url, pgn: game.pgn });
  }
  if (platform === "lichess") {
    const url = new URL(`https://lichess.org/api/games/user/${username}`);
    url.search = new URLSearchParams({ max: String(limit + 1 + skip), pgnInJson: "true", clocks: "true", opening: "true" }).toString();
    if (cursor) url.searchParams.set("until", String(cursor.timestamp + 1));
    const body = await (await request(url, "application/x-ndjson", signal)).text();
    for (const line of body.trim().split(/\r?\n/)) {
      if (!line.trim()) continue;
      const game = JSON.parse(line);
      if (typeof game.pgn !== "string" || typeof game.id !== "string") throw new Error("Invalid Lichess game.");
      const nextCursor = append({ url: `https://lichess.org/${game.id}`, pgn: game.pgn, timestamp: game.createdAt });
      if (nextCursor) return { games, nextCursor };
    }
    return { games };
  }
  const base = `https://api.chess.com/pub/player/${username.toLowerCase()}/games/`;
  const indexResponse = await request(new URL(base + "archives"), "application/json", signal);
  const index = JSON.parse(await indexResponse.text());
  const months: string[] = index.archives.map((archive: string) => {
    const month = new URL(archive).pathname.match(/\/(\d{4}\/\d{2})$/)?.[1];
    if (!month) throw new Error("Invalid Chess.com archive.");
    return month;
  });
  const lastMonth = cursor && new Date(cursor.timestamp).toISOString().slice(0, 7).replace("-", "/");
  for (const month of months.sort().reverse()) {
    if (lastMonth && month > lastMonth) continue;
    const response = await request(new URL(base + month), "application/json", signal);
    const archive = JSON.parse(await response.text());
    const entries: Array<PublicGame & { end_time: number }> = archive.games;
    for (const game of entries.sort((a, b) => b.end_time - a.end_time || a.url.localeCompare(b.url))) {
      if (typeof game.pgn !== "string" || typeof game.url !== "string") continue;
      const nextCursor = append({ ...game, timestamp: game.end_time * 1000 });
      if (nextCursor) return { games, nextCursor };
    }
  }
  return { games };
}
