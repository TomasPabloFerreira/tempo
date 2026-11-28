import { markedNote } from "./reviewMarks.js";

const references =
  /\[([^\]\n]+)\]\(#([a-h][1-8]|file-[a-h])\)|\b(?:columna|colonne|coluna|colonna|file)\s+["'«“]?([a-h])\b|\b([a-h])[-‑– ]files?\b|\b(?:pe[oó]n|alfil|torre|dama|rey|caballo)\s+(?:de|en)\s+([a-h][1-8])\b|\b([a-h][1-8])\b/giu;

const accent = "rgb(233 167 46 / 82%)";
const segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });

export function noteReferences(note, marks) {
  const text = note.replace(/\[%[^\]]*\]/g, "").trim();
  if (Array.isArray(marks)) return markedNote(text, marks);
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
    parts.push(text.slice(cursor, match.index), {
      label: label ?? match[0],
      target,
      offset: match.index,
    });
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

export function replayLesson(note, marks) {
  const parsed = noteReferences(note, marks);
  if (parsed.groups) {
    const summary = markedNote(parsed.text.split("\n\n")[0], marks);
    return { ...parsed, summary, hasMore: summary.text !== parsed.text };
  }
  const prose = parsed.text
    .replace(/\s*\([+−-]\d+[.,]\d+\)/gu, "")
    .replace(/\s+y (?:una |la )?evaluación[^.!?\n]*/giu, "")
    .replace(
      /(?:^|(?<=[.!?\n]))\s*(?:\d+\.{1,3}\s*)?\S+\s+(?:coincide con (?:la elección|la recomendación) de Leela y|matches Leela[’']s (?:choice|recommendation) and)\s+(\p{L})/giu,
      (_, first) => " " + first.toLocaleUpperCase(),
    )
    .replace(/^[ \t]*\d+\.{1,3}\s*(?=[KQRBNa-h])/gmu, "");
  const sentences = Array.from(segmenter.segment(prose), ({ segment }) => segment.trim());
  const technical =
    /leela|centip[a-zó]+|\bnod(?:es|os)\b|[+−-]\d+[.,]\d+|\b\d+\.{1,3}\s*[KQRBNPa-h]|perspectiva blanca/iu;
  const candidates = sentences.filter((text) => {
    const words = text.replace(
      /\b(?:[KQRBN]?[a-h1-8]{0,2}x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#?!]*/g,
      "",
    );
    return !technical.test(text) && /\p{L}{3}/u.test(words);
  });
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
      if (part.color) {
        mark.style.backgroundColor = part.color + "44";
        mark.style.textDecorationColor = part.color;
      }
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

function pawnFork(game, move) {
  if (move?.piece !== "p" || move.promotion) return [];
  const files = "abcdefgh";
  const file = files.indexOf(move.to[0]);
  const rank = Number(move.to[1]) + (move.color === "w" ? 1 : -1);
  const targets = [files[file - 1], files[file + 1]].flatMap((adjacent) => {
    if (!adjacent) return [];
    const square = adjacent + rank;
    const piece = game.get(square);
    return piece && piece.color !== move.color && piece.type !== "p" ? [square] : [];
  });
  return targets.length === 2
    ? targets.map((endSquare) => ({ startSquare: move.to, endSquare, color: accent }))
    : [];
}

export function lessonArrows(game, move, lesson, nextSan) {
  if (!move || !lesson.text) return [];
  const mentionsFork =
    /doble ataque|ataque doble|tenedor|horquilla|simult[aá]ne|fork|double attack|both pieces|fourchette|forchetta|gabel/iu.test(
      lesson.text,
    );
  const supportsFork = (arrows) =>
    arrows.length > 0 &&
    (mentionsFork ||
      arrows.every((a) => lesson.text.toLowerCase().includes(a.endSquare)) ||
      arrows.some(
        (a) =>
          lesson.arrow?.startSquare === a.startSquare && lesson.arrow.endSquare === a.endSquare,
      ));
  const current = pawnFork(game, move);
  if (supportsFork(current)) return current;
  if (nextSan && /^[a-h]/.test(nextSan)) {
    const next = game.moves({ verbose: true }).find((candidate) => candidate.san === nextSan);
    const upcoming = pawnFork(game, next);
    if (supportsFork(upcoming))
      return [
        { startSquare: next.from, endSquare: next.to, color: "rgba(233, 167, 46, 0.42)" },
        ...upcoming,
      ];
  }
  const arrow = singleLessonArrow(game, move, lesson);
  return arrow ? [arrow] : [];
}

function singleLessonArrow(game, move, lesson) {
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
