const references =
  /\[([^\]\n]+)\]\(#([a-h][1-8]|file-[a-h])\)|\b(?:columna|colonne|coluna|colonna|file)\s+["'«“]?([a-h])\b|\b([a-h])[-‑– ]files?\b|\b(?:pe[oó]n|alfil|torre|dama|rey|caballo)\s+(?:de|en)\s+([a-h][1-8])\b|\b([a-h][1-8])\b/giu;

const accent = "rgb(233 167 46 / 82%)";
const segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });

export function noteReferences(note) {
  const text = note.replace(/\[%[^\]]*\]/g, "").trim();
  const arrow = /\[%cal\s+[GRYB]([a-h][1-8])([a-h][1-8])(?=[,\s\]])/i.exec(note);
  const square = /\[%csl\s+[GRYB]([a-h][1-8])(?=[,\s\]])/i.exec(note)?.[1];
  const parts = [];
  let cursor = 0;
  for (const match of text.matchAll(references)) {
    const [, label, linked, file, leadingFile, pieceSquare, coordinate] = match;
    const target = (
      linked ??
      pieceSquare ??
      coordinate ??
      `file-${file ?? leadingFile}`
    ).toLowerCase();
    parts.push(text.slice(cursor, match.index), { label: label ?? match[0], target });
    cursor = match.index + match[0].length;
  }
  parts.push(text.slice(cursor));
  return {
    text,
    parts,
    square: square?.toLowerCase(),
    arrow: arrow && {
      startSquare: arrow[1].toLowerCase(),
      endSquare: arrow[2].toLowerCase(),
      color: accent,
    },
  };
}

export function replayLesson(note) {
  const parsed = noteReferences(note);
  const prose = parsed.text
    .replace(/\s*\([+−-]\d+[.,]\d+\)/gu, "")
    .replace(/\s+y (?:una |la )?evaluación[^.!?\n]*/giu, "")
    .replace(/^[ \t]*\d+\.{1,3}\s*(?=[KQRBNa-h])/gmu, "");
  const sentences = Array.from(segmenter.segment(prose), ({ segment }) => segment.trim());
  const technical =
    /leela|centip[a-zó]+|\bnod(?:es|os)\b|[+−-]\d+[.,]\d+|\b\d+\.{1,3}\s*[KQRBNPa-h]|perspectiva blanca/iu;
  const candidates = sentences.filter((text) => !technical.test(text) && /\p{L}{3}/u.test(text));
  const sentence =
    candidates.find((text) =>
      /abre|libera|permite|estructura|atac|amenaz|defiend|control|protege|opens|attack|threat|defend/iu.test(
        text,
      ),
    ) ??
    candidates[0] ??
    "";
  const clipped =
    sentence.length > 180 ? sentence.slice(0, 177).replace(/\s+\S*$/, "") + "…" : sentence;
  return { ...parsed, summary: noteReferences(clipped), hasMore: clipped !== parsed.text };
}

export function renderNote(element, note, focus) {
  element.replaceChildren(
    ...note.parts.map((part) => {
      if (typeof part === "string") return part;
      const mark = document.createElement(focus ? "button" : "span");
      mark.className = "board-reference";
      mark.textContent = part.label;
      if (focus) {
        mark.type = "button";
        mark.onpointerenter = mark.onfocus = () => focus(part.target);
        mark.onpointerleave = mark.onblur = () => {
          if (!mark.matches(":hover, :focus")) focus(null);
        };
        mark.onclick = () => focus(part.target);
      }
      return mark;
    }),
  );
}

export function highlightReference(styles, target) {
  if (!target) return;
  const squares = target.startsWith("file-")
    ? Array.from("12345678", (rank) => target.at(-1) + rank)
    : [target];
  for (const square of squares)
    styles[square] = {
      ...styles[square],
      backgroundImage: "linear-gradient(rgb(233 167 46 / 48%) 0 0)",
    };
}

export function lessonArrow(game, move, lesson) {
  if (!move || !lesson.text) return null;
  if (
    lesson.arrow &&
    lesson.arrow.startSquare !== lesson.arrow.endSquare &&
    game.get(lesson.arrow.startSquare)
  )
    return lesson.arrow;
  if (
    move.piece !== "p" ||
    !/alfil|bishop|diagonal|fou\b|bispo|alfiere|läufer/iu.test(lesson.summary.text)
  )
    return null;
  const files = "abcdefgh";
  for (const piece of game.board().flat()) {
    if (piece?.type !== "b" || piece.color !== move.color) continue;
    const x = files.indexOf(piece.square[0]),
      y = Number(piece.square[1]);
    const dx = files.indexOf(move.from[0]) - x,
      dy = Number(move.from[1]) - y;
    if (!dx || Math.abs(dx) !== Math.abs(dy)) continue;
    let endSquare = null;
    for (let step = 1; step < 8; step++) {
      const file = files[x + step * Math.sign(dx)],
        rank = y + step * Math.sign(dy);
      if (!file || rank < 1 || rank > 8) break;
      const square = file + rank,
        blocker = game.get(square);
      if (blocker?.color === piece.color) break;
      if (step >= Math.abs(dx)) endSquare = square;
      if (blocker) break;
    }
    if (endSquare && endSquare !== move.from)
      return { startSquare: piece.square, endSquare, color: accent };
  }
  return null;
}
