const el = (id) => document.getElementById(id);
const width = 320;
const height = 60;

function point(score, whiteToMove) {
  if (!score) return null;
  if (score.kind === "mate") {
    const whiteWins = score.score ? score.score > 0 : !whiteToMove;
    return {
      y: whiteWins ? 2 : height - 2,
      label: whiteWins ? "+M" + Math.abs(score.score) : "−M" + Math.abs(score.score),
    };
  }
  const pawns = score.score / 100;
  return {
    y: 2 + (height - 4) / (1 + Math.exp(pawns / 2.2)),
    label: (pawns > 0 ? "+" : "") + pawns.toFixed(2),
  };
}

export function evaluationTimeline(onSelect) {
  const chart = el("evalTimeline");
  let maximum = 0,
    current = 0;
  let cachedEntries, cachedLength, cachedCount, cachedRoot;
  function select(ply) {
    const target = Math.max(0, Math.min(maximum, ply));
    if (target !== current) onSelect(target);
  }
  function pointer(event) {
    const bounds = chart.getBoundingClientRect();
    if (bounds.width) select(Math.round((maximum * (event.clientX - bounds.left)) / bounds.width));
  }
  chart.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    chart.setPointerCapture(event.pointerId);
    chart.focus({ preventScroll: true });
    pointer(event);
  };
  chart.onpointermove = (event) => {
    if (chart.hasPointerCapture(event.pointerId)) pointer(event);
  };
  chart.onkeydown = (event) => {
    const target = {
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      Home: 0,
      End: maximum,
    }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      select(target);
    }
  };
  return (review, line, index, root) => {
    const entries = review?.entries;
    const section = el("evaluationHistory");
    section.hidden = !review?.reviewedGame || !line.length;
    if (section.hidden) return;
    maximum = line.length;
    current = index;
    const startsWhite = root.split(" ")[1] === "w";
    const at = (ply) => point(entries[ply]?.score, ply % 2 === 0 ? startsWhite : !startsWhite);
    const x = (ply) => (width * ply) / maximum;
    if (
      entries !== cachedEntries ||
      entries.length !== cachedCount ||
      maximum !== cachedLength ||
      root !== cachedRoot
    ) {
      cachedEntries = entries;
      cachedCount = entries.length;
      cachedLength = maximum;
      cachedRoot = root;
      const white = [],
        black = [],
        curve = [],
        dots = [];
      let segment = [];
      for (let ply = 0; ply <= entries.length; ply++) {
        const sample = at(ply);
        if (sample) {
          segment.push([x(ply), sample.y]);
          continue;
        }
        if (segment.length) {
          const start = segment[0][0],
            end = segment.at(-1)[0];
          const path = "M" + segment.map((p) => p.join(" ")).join("L");
          curve.push(path);
          white.push(path + `V${height}H${start}Z`);
          black.push(path + `V0H${start}Z`);
          if (start === end) dots.push(`M${start - 1} ${segment[0][1]}h2`);
          segment = [];
        }
      }
      el("timelineWhite").setAttribute("d", white.join(""));
      el("timelineBlack").setAttribute("d", black.join(""));
      el("timelineCurve").setAttribute("d", curve.concat(dots).join(""));
    }
    const score = at(index);
    const label = index ? line[index - 1] : "Start";
    el("timelineValue").textContent = score?.label ?? "—";
    chart.setAttribute("aria-valuemax", maximum);
    chart.setAttribute("aria-valuenow", index);
    chart.setAttribute("aria-valuetext", label + (score ? ", " + score.label : ""));
    el("timelineCursor").setAttribute("d", `M${x(index)} 0V${height}`);
  };
}
