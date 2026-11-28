const colors = ["#f4c877", "#87cbed", "#c3a8e9", "#83d6b5", "#eda2ae", "#afc979"];

const references =
  /\[([^\]\n]+)\]\(#([a-h][1-8]|file-[a-h])\)|\b(?:columna|colonne|coluna|colonna|file)\s+["'«“]?([a-h])\b|\b([a-h])[-‑– ]files?\b|\b(?:pe[oó]n|alfil|torre|dama|rey|caballo)\s+(?:de|en)\s+([a-h][1-8])\b|\b([a-h][1-8])\b/giu;

export function noteReferences(note) {
  const parts = [];
  const targets = new Map();
  let cursor = 0;
  for (const match of note.matchAll(references)) {
    const [, label, linked, file, leadingFile, pieceSquare, square] = match;
    const target = (linked ?? pieceSquare ?? square ?? `file-${file ?? leadingFile}`).toLowerCase();
    if (!targets.has(target)) targets.set(target, colors[targets.size % colors.length]);
    parts.push(note.slice(cursor, match.index), {
      label: label ?? match[0],
      color: targets.get(target),
    });
    cursor = match.index + match[0].length;
  }
  parts.push(note.slice(cursor));
  return { parts, targets };
}

export function renderNote(element, { parts }) {
  element.replaceChildren(
    ...parts.map((part) => {
      if (typeof part === "string") return part;
      const mark = document.createElement("mark");
      mark.className = "board-reference";
      mark.style.backgroundColor = part.color;
      mark.textContent = part.label;
      return mark;
    }),
  );
}

export function highlightReferences(styles, targets) {
  for (const [target, color] of targets) {
    if (!target.startsWith("file-")) continue;
    for (let rank = 1; rank <= 8; rank++) {
      const square = target.at(-1) + rank;
      styles[square] = { ...styles[square], backgroundColor: color };
    }
  }
  for (const [target, color] of targets) {
    if (target.startsWith("file-")) continue;
    const file = targets.get("file-" + target[0]);
    styles[target] = {
      ...styles[target],
      backgroundColor: color,
      ...(file ? { boxShadow: `inset 0 0 0 4px ${file}` } : {}),
    };
  }
}
