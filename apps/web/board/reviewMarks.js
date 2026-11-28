const colors = {
  amber: "#e8a229",
  blue: "#489bed",
  green: "#42b881",
  red: "#ec6568",
  purple: "#ad82e6",
};
const files = "abcdefgh";
const ranks = "12345678";
const coordinate = /^[a-h][1-8]$/;

export function markedNote(text, marks) {
  const groups = marks.flatMap((mark) =>
    mark &&
    Object.hasOwn(colors, mark.color) &&
    typeof mark.label === "string" &&
    mark.label.length &&
    Array.isArray(mark.targets)
      ? [{ label: mark.label, color: colors[mark.color], targets: mark.targets }]
      : [],
  );
  const spans = groups
    .flatMap(({ label, color }, index) => {
      const offset = text.indexOf(label);
      return offset < 0 ? [] : [{ offset, label, color, target: "mark-" + index }];
    })
    .sort((a, b) => a.offset - b.offset || b.label.length - a.label.length);
  const parts = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.offset < cursor) continue;
    parts.push(text.slice(cursor, span.offset), span);
    cursor = span.offset + span.label.length;
  }
  parts.push(text.slice(cursor));
  return { text, parts, groups };
}

function geometry(target) {
  if (typeof target !== "string") return [];
  if (coordinate.test(target)) return [target];
  const [kind, from, to, extra] = target.split("-");
  if (extra !== undefined) return [];
  if (kind === "file" && !to && /^[a-h]$/.test(from))
    return Array.from(ranks, (rank) => from + rank);
  if (kind === "rank" && !to && /^[1-8]$/.test(from))
    return Array.from(files, (file) => file + from);
  if (!coordinate.test(from) || !coordinate.test(to) || from === to) return [];
  if (kind === "arrow") return [{ startSquare: from, endSquare: to }];
  const x = files.indexOf(from[0]);
  const y = Number(from[1]);
  const dx = files.indexOf(to[0]) - x;
  const dy = Number(to[1]) - y;
  if (kind !== "diagonal" || Math.abs(dx) !== Math.abs(dy)) return [];
  return Array.from(
    { length: Math.abs(dx) + 1 },
    (_, i) => files[x + i * Math.sign(dx)] + (y + i * Math.sign(dy)),
  );
}

export function drawReviewMarks(styles, groups, focus) {
  const arrows = [];
  const squares = new Map();
  for (const [index, group] of groups.entries()) {
    const dim = focus && focus !== "mark-" + index;
    for (const target of new Set(group.targets)) {
      for (const item of geometry(target)) {
        if (typeof item === "string") {
          const layers = squares.get(item) ?? new Set();
          layers.add(group.color + (dim ? "20" : "88"));
          squares.set(item, layers);
        } else {
          arrows.push({ ...item, color: group.color + (dim ? "44" : "ea") });
        }
      }
    }
  }
  for (const [square, layers] of squares) {
    const stops = Array.from(
      layers,
      (color, i) =>
        color + " " + (100 * i) / layers.size + "% " + (100 * (i + 1)) / layers.size + "%",
    );
    styles[square] = {
      ...styles[square],
      backgroundImage: "linear-gradient(135deg, " + stops.join(", ") + ")",
    };
  }
  return arrows;
}
