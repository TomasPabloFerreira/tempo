import { drawReviewMarks } from "./reviewMarks.js";
import { evaluationTimeline } from "./evaluationTimeline.js";
import { Chess, DEFAULT_POSITION, validateFen } from "chess.js";
import React from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { Chessboard, ChessboardProvider, SparePiece } from "react-chessboard";

import {
  noteReferences,
  renderNote,
  replayLesson,
  lessonArrows,
  highlightReference,
} from "./noteReferences.js";

const el = (id) => document.getElementById(id);
const renderTimeline = evaluationTimeline((ply) => jump(ply, false, false));
const boardRoot = createRoot(el("board"));
const pieceName = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
let game = new Chess(),
  root = DEFAULT_POSITION,
  line = [],
  index = 0;
let flipped = false,
  selected = null,
  editing = false,
  brush = "wK",
  setup = {};
let players = "",
  opening = "";

let userPlies = [];
let review;
let replaying = false;
let previewNote = null;
let replayReference = null;
let replayTimer;
const replayEnd = () => Math.min(line.length, (review?.entries.length ?? 1) - 1);
let initialized = false;
let playback = null;

function setupPosition() {
  return Array.from({ length: 8 }, (_, rank) =>
    Array.from("abcdefgh", (file) => {
      const piece = setup[file + (8 - rank)];
      if (!piece) return "1";
      return piece[0] === "w" ? piece[1] : piece[1].toLowerCase();
    })
      .join("")
      .replace(/1+/g, (empty) => String(empty.length)),
  ).join("/");
}

function saveBoard() {
  if (!initialized || window.parent === window) return;
  const state = editing
    ? { empty: true, setup, turn: el("color").value }
    : { root, line, players, opening, userPlies, review };
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  const seed = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  window.parent.postMessage(
    { type: "tempo:board-save", seed, visiblePly: editing ? 0 : index },
    "*",
  );
}

function stopPlayback() {
  clearInterval(playback);
  playback = null;
}

function jump(n, autoplay = false, advanceUnannotated = true) {
  clearTimeout(replayTimer);
  replayReference = null;
  el("replayDetails").open = false;
  if (!autoplay || n === line.length) stopPlayback();
  if (replaying && (n < 1 || n > replayEnd())) replaying = false;
  game = new Chess(root);
  for (const move of line.slice(0, n)) game.move(move);
  index = n;
  selected = null;
  render();
  if (
    advanceUnannotated &&
    replaying &&
    n < replayEnd() &&
    !noteReferences(review.entries[n]?.note ?? "").text
  ) {
    replayTimer = setTimeout(() => {
      if (replaying && index === n) jump(n + 1);
    }, 520);
  } else saveBoard();
}
function readReview(imported, history, notes) {
  const headers = imported.getHeaders();
  const root = headers.FEN || DEFAULT_POSITION;
  const comments = new Map(imported.getComments().map(({ fen, comment }) => [fen, comment]));

  if (headers.TempoAnalysis || comments.size || notes.length) {
    const reviewedGame =
      Boolean(headers.TempoAnalysis) ||
      [...comments.values()].some((text) => text.includes("[%eval"));
    const entries = [root, ...history.map((move) => move.after)].map((fen) => {
      const comment = comments.get(fen) ?? "";
      const evaluation = /\[%eval\s+(#?)([+-]?\d+(?:\.\d+)?)(?:,\d+)?\]/.exec(comment);
      return {
        note: comment.replace(/\[%(?!cal\b|csl\b)[^\]]*\]/gi, "").trim(),
        score: evaluation
          ? {
              kind: evaluation[1] ? "mate" : "cp",
              score: Math.round(Number(evaluation[2]) * (evaluation[1] ? 1 : 100)),
            }
          : null,
      };
    });
    for (const { ply, text, marks } of notes) {
      const entry = entries[ply];
      if (ply < 1 || !entry) continue;
      entry.note = [text.trim(), entry.note].filter(Boolean).join("\n\n");
      if (Array.isArray(marks)) entry.marks = [...(entry.marks ?? []), ...marks];
    }
    if (reviewedGame || entries.some((entry) => entry.note))
      return { entries, reviewedGame, nodes: Number(headers.TempoAnalysisNodes) || 200 };
  }
}
function importGame(pgn, notes = []) {
  const imported = new Chess();
  imported.loadPgn(pgn);
  replaying = false;
  const headers = imported.getHeaders();
  root = headers.FEN || DEFAULT_POSITION;
  const history = imported.history({ verbose: true });
  line = history.map((move) => move.san);
  review = readReview(imported, history, notes);
  userPlies = [];
  opening = [headers.Opening, headers.Variation]
    .filter((value) => value && value !== "?")
    .join(" · ");
  players = [headers.White, headers.Black].filter((name) => name && name !== "?").join(" · ");
  editing = false;
  evaluatedFen = undefined;
  jump(line.length);
}
async function pick(square) {
  if (replaying) return;
  stopPlayback();
  el("notice").textContent = "";
  if (editing) {
    if (brush) setup[square] = brush;
    else delete setup[square];
    saveBoard();
  } else {
    const moves = selected
      ? game.moves({ square: selected, verbose: true }).filter((m) => m.to === square)
      : [];
    if (moves.length) {
      let move = moves[0];
      if (move.promotion) {
        const dialog = el("promotion");
        dialog.returnValue = "";
        el("promoteTo").value = "q";
        dialog.showModal();
        await new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
        if (dialog.returnValue !== "accept") return;
        const choice = el("promoteTo").value;
        move = moves.find((m) => m.promotion === choice);
        if (!move) return;
      }
      playMove(move.san);
      return;
    } else
      selected = selected !== square && game.get(square)?.color === game.turn() ? square : null;
  }
  render();
}
function playMove(san) {
  stopPlayback();
  replaying = false;
  game.move(san);
  if (line[index] !== san) {
    line.splice(index, line.length - index, san);
    if (review) review.entries.length = Math.min(review.entries.length, index + 1);
    if (userPlies) userPlies = [...userPlies.filter((ply) => ply <= index), index + 1];
  }
  index++;
  selected = null;
  render();
  saveBoard();
}
function button(text, action) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = action;
  return b;
}
let evaluatedFen;
let evalTimer;
const analysisCache = new Map();
const variationEstimates = new Map();

function rememberVariations(fen, lines) {
  for (const line of [...lines].reverse()) {
    const board = new Chess(fen);
    const moves = line.moves.split(/\s+/).filter((token) => !/^\d+\.+$/.test(token));
    let score = line.score;
    for (const [i, san] of moves.entries()) {
      const whiteMoved = board.turn() === "w";
      board.move(san);
      if (line.kind === "mate" && score > 0 === whiteMoved) score -= Math.sign(score);
      let turn = board.turn();
      let number = board.moveNumber();
      const remaining = moves.slice(i + 1).map((move, j) => {
        const prefix = turn === "w" ? number + ". " : j === 0 ? number + "... " : "";
        if (turn === "b") number++;
        turn = turn === "w" ? "b" : "w";
        return prefix + move;
      });
      const key = board.fen();
      variationEstimates.delete(key);
      variationEstimates.set(key, { kind: line.kind, score, moves: remaining.join(" ") });
      if (variationEstimates.size > 512)
        variationEstimates.delete(variationEstimates.keys().next().value);
    }
  }
}
const variantColors = ["#ff9900", "rgba(255, 196, 99, 0.72)", "rgba(255, 214, 148, 0.58)"];
let variantArrows = [];
let hoveredArrow = null;
let focusedArrow = null;
el("showVariants").onchange = renderBoard;

function showEvaluation(lines, status = "", state = "idle") {
  el("evalSpinner").hidden = state !== "loading";
  el("evalInstall").hidden = state !== "missing";
  el("evalBar").setAttribute("aria-busy", String(state === "loading"));
  const area = el("variations");
  area.replaceChildren();
  hoveredArrow = null;
  focusedArrow = null;
  variantArrows = [];
  const legalMoves = lines.length ? game.moves({ verbose: true }) : [];
  for (const [rank, { kind, score, moves }] of lines.entries()) {
    const firstMove = /^\d+\.{1,3}\s+(\S+)/.exec(moves)?.[1];
    const row = document.createElement(firstMove ? "button" : "div");
    if (firstMove) {
      const move = legalMoves.find((candidate) => candidate.san === firstMove);
      if (move && rank < variantColors.length) {
        const arrow = {
          startSquare: move.from,
          endSquare: move.to,
          color: variantColors[rank],
        };
        variantArrows.unshift(arrow);
        row.onmouseenter = () => {
          hoveredArrow = arrow;
          renderBoard();
        };
        row.onmouseleave = () => {
          hoveredArrow = null;
          renderBoard();
        };
        row.onfocus = () => {
          focusedArrow = arrow;
          renderBoard();
        };
        row.onblur = () => {
          focusedArrow = null;
          renderBoard();
        };
      }
      row.type = "button";
      row.onclick = () => playMove(firstMove);
    }
    row.className = "variation";
    const label = document.createElement("b");
    label.textContent =
      kind === "result"
        ? score > 0
          ? "1–0"
          : "0–1"
        : kind === "mate"
          ? (score < 0 ? "−" : "") + "M" + Math.abs(score)
          : (score > 0 ? "+" : "") + (score / 100).toFixed(2);
    const text = document.createElement("span");
    text.textContent = moves;
    row.append(label, text);
    area.append(row);
  }
  if (!lines.length) area.textContent = status;
  if (state === "loading") {
    el("evalBar").setAttribute("aria-label", status);
    return;
  }
  const best = lines[0];
  const share = !best
    ? 0
    : best.kind !== "cp"
      ? best.score < 0
        ? 0
        : 100
      : 100 / (1 + Math.exp(-best.score / 220));
  el("evalBar").toggleAttribute("data-scored", !!best);
  el("whiteShare").style.height = share + "%";
  el("evalBar").setAttribute(
    "aria-label",
    best ? "White evaluation: " + area.querySelector("b").textContent : status,
  );
}
window.addEventListener("message", ({ source, data }) => {
  if (
    source !== window.parent ||
    data?.type !== "tempo:board-evaluation" ||
    data.fen !== evaluatedFen
  )
    return;
  if (Array.isArray(data.result) && data.result.length) {
    if (analysisCache.size >= 64) analysisCache.delete(analysisCache.keys().next().value);
    analysisCache.set(evaluatedFen, data.result);
    rememberVariations(evaluatedFen, data.result);
    showEvaluation(data.result);
  } else
    showEvaluation(
      [],
      data.result === "missing" ? "Leela is not installed" : "Evaluation unavailable",
      data.result === "missing" ? "missing" : "idle",
    );
  renderBoard();
});
function updateEvaluation() {
  if (!initialized) return;
  el("evalBar").toggleAttribute("data-flipped", flipped);
  const fen = editing ? null : game.fen();
  if (fen === evaluatedFen) return;
  evaluatedFen = fen;
  clearTimeout(evalTimer);
  window.parent.postMessage({ type: "tempo:board-evaluate", fen: null }, "*");
  if (!fen) return showEvaluation([], "Set up a position to analyze");
  if (game.isCheckmate())
    return showEvaluation([
      { kind: "result", score: game.turn() === "w" ? -1 : 1, moves: "Checkmate" },
    ]);
  if (game.isDraw()) return showEvaluation([{ kind: "cp", score: 0, moves: "Draw" }]);
  const saved = review?.entries[index];
  if (review?.reviewedGame && saved) {
    return showEvaluation(
      saved.score ? [{ ...saved.score, moves: "Game analysis" }] : [],
      "No saved evaluation",
    );
  }
  if (analysisCache.has(fen)) return showEvaluation(analysisCache.get(fen));
  if (window.parent === window) return showEvaluation([], "Open this board in Tempo for analysis");
  const estimate = variationEstimates.get(fen);
  if (estimate) showEvaluation([estimate]);
  else showEvaluation([], "Analyzing…", "loading");
  evalTimer = setTimeout(
    () => window.parent.postMessage({ type: "tempo:board-evaluate", fen }, "*"),
    200,
  );
}

function render() {
  previewNote = null;
  updateEvaluation();
  renderBoard();
  renderControls();
}
function renderBoard() {
  const squareStyles = {};
  const previous = !editing && game.history({ verbose: true }).at(-1);
  if (previous) {
    for (const square of [previous.from, previous.to])
      squareStyles[square] = {
        backgroundColor: "color-mix(in srgb, var(--board-primary) 35%, #e5f3b9)",
      };
  }
  if (selected && !editing) {
    squareStyles[selected] = {
      boxShadow: "inset 0 0 0 2px white, inset 0 0 0 4px var(--board-primary)",
    };
    for (const move of game.moves({ square: selected, verbose: true })) {
      squareStyles[move.to] = {
        backgroundImage:
          "radial-gradient(circle closest-side, rgb(0 0 0 / 16%) 32%, transparent 34%)",
      };
    }
  }
  const lesson = replaying
    ? replayLesson(review.entries[index]?.note ?? "", review.entries[index]?.marks)
    : null;
  const annotation = lesson ?? previewNote;
  let arrows = !replaying && el("showVariants").checked ? variantArrows : [];
  if (annotation?.groups) {
    arrows = drawReviewMarks(squareStyles, annotation.groups, replayReference);
  } else if (annotation) {
    const teaching =
      lesson && !replayReference ? lessonArrows(game, previous, lesson, line[index]) : [];
    if (lesson) arrows = teaching;
    const parts = lesson?.summary.parts ?? annotation.parts;
    const target =
      replayReference ??
      (teaching.length
        ? null
        : (annotation.square ?? parts.find((part) => typeof part !== "string")?.target));
    highlightReference(squareStyles, target);
  }
  const highlightedArrow = !annotation && !replaying && (hoveredArrow ?? focusedArrow);
  const options = {
    id: "tempo-study",
    position: editing
      ? Object.fromEntries(
          Object.entries(setup).map(([square, pieceType]) => [square, { pieceType }]),
        )
      : game.fen(),
    boardOrientation: flipped ? "black" : "white",
    lightSquareStyle: { backgroundColor: "var(--board-light)" },
    darkSquareStyle: { backgroundColor: "var(--board-dark)" },
    lightSquareNotationStyle: { color: "var(--board-primary)" },
    darkSquareNotationStyle: { color: "var(--board-ink)" },
    squareStyles,
    arrows: highlightedArrow
      ? [
          ...arrows
            .filter((arrow) => arrow !== highlightedArrow)
            .map((arrow) => ({ ...arrow, color: "rgba(255, 202, 119, 0.38)" })),
          { ...highlightedArrow, color: "#ff6300" },
        ]
      : arrows,
    allowAutoScroll: false,
    canDragPiece: ({ piece }) => !replaying && (editing || piece.pieceType[0] === game.turn()),
    onPieceDrag: ({ square }) => {
      if (editing || !square) return;
      stopPlayback();
      selected = square;
      render();
    },
    onSquareClick: ({ square }) => pick(square),
    onPieceDrop: ({ sourceSquare, targetSquare, piece }) => {
      if (!targetSquare) return false;
      if (editing) {
        if (!piece.isSparePiece) delete setup[sourceSquare];
        setup[targetSquare] = piece.pieceType;
        saveBoard();
        render();
        return true;
      }
      if (
        !game
          .moves({ square: sourceSquare, verbose: true })
          .some((move) => move.to === targetSquare)
      )
        return false;
      selected = sourceSquare;
      void pick(targetSquare);
      return true;
    },
  };
  boardRoot.render(
    <ChessboardProvider options={options}>
      <Chessboard />
      {editing &&
        createPortal(
          ["w", "b"].flatMap((side) =>
            Array.from("KQRBNP", (type) => {
              const code = side + type;
              return (
                <button
                  key={code}
                  className={brush === code ? "active" : ""}
                  aria-label={(side === "w" ? "White " : "Black ") + pieceName[type.toLowerCase()]}
                  onClick={() => {
                    brush = code;
                    render();
                  }}
                >
                  <SparePiece pieceType={code} />
                </button>
              );
            }),
          ),
          el("palette"),
        )}
    </ChessboardProvider>,
  );
}
let reviewKey;
let reviewTimer;
let reviewSequence = 0;
let pendingReviewKey;
const isReviewed = () => review?.reviewedGame && review.entries.length === line.length + 1;
let reviewStatus = "idle";
function requestReview(start) {
  clearTimeout(reviewTimer);
  if (start) setReviewStatus("running");
  pendingReviewKey = JSON.stringify([reviewKey, ++reviewSequence]);
  window.parent.postMessage(
    {
      type: "tempo:board-review",
      root,
      line,
      start,
      rerun: Boolean(isReviewed()),
      nodes: Number(el("reviewNodes").value),
      key: pendingReviewKey,
    },
    "*",
  );
}
function setReviewStatus(status) {
  reviewStatus = status;
  const button = el("requestReview");
  el("reviewControls").hidden = replaying || !reviewKey || status === "disabled";
  el("reviewNodes").disabled = status === "running";
  button.disabled = status === "running";
  el("reviewError").hidden = status !== "failed" || el("reviewControls").hidden;
  button.textContent =
    status === "running"
      ? "Analyzing game…"
      : status === "failed" || review?.reviewedGame
        ? "Re-run game analysis"
        : "Run game analysis";
}
function syncReviewButton() {
  const key =
    initialized && !editing && line.length && window.parent !== window
      ? JSON.stringify([root, line])
      : null;
  if (key === reviewKey) return;
  clearTimeout(reviewTimer);
  reviewKey = key;
  setReviewStatus("idle");
  if (key) requestReview(false);
}
el("requestReview").onclick = () => requestReview(true);
window.addEventListener("message", ({ source, data }) => {
  if (
    source !== window.parent ||
    data?.type !== "tempo:board-review-result" ||
    !reviewKey ||
    data.key !== pendingReviewKey
  )
    return;
  if (data.result.status === "idle" && reviewStatus === "running") return;
  clearTimeout(reviewTimer);
  if (data.result.status === "complete") {
    if (isReviewed() && data.result.requestId && review.requestId === data.result.requestId) {
      setReviewStatus("idle");
      return;
    }
    try {
      const imported = new Chess();
      imported.loadPgn(data.result.pgn);
      const history = imported.history({ verbose: true });
      if (
        history[0]?.before !== new Chess(root).fen() ||
        history.length !== line.length ||
        history.some((move, i) => move.san !== line[i])
      )
        throw Error();
      const updated = readReview(imported, history, data.result.notes ?? []);
      if (!updated?.reviewedGame) throw Error();
      if (review && !review.reviewedGame)
        for (const [i, entry] of updated.entries.entries()) {
          const prior = review.entries[i]?.note;
          if (!entry.marks && review.entries[i]?.marks) entry.marks = review.entries[i].marks;
          if (prior && !entry.note.includes(prior))
            entry.note = [prior, entry.note].filter(Boolean).join("\n\n");
        }
      updated.requestId = data.result.requestId;
      review = updated;
      setReviewStatus("idle");
      evaluatedFen = undefined;
      render();
      saveBoard();
    } catch {
      setReviewStatus("failed");
    }
  } else {
    setReviewStatus(data.result.status);
    if (reviewStatus === "running") reviewTimer = setTimeout(() => requestReview(false), 4000);
  }
});
function exitReplay() {
  clearTimeout(replayTimer);
  replayReference = null;
  replaying = false;
  render();
  el("replay").focus();
}
el("replay").onclick = () => {
  if (replayEnd() < 1) return;
  replaying = true;
  jump(1);
  el("replayNext").focus();
};
el("exitReplay").onclick = exitReplay;
el("replayBack").onclick = () => {
  let ply = index - 1;
  while (ply > 0 && !noteReferences(review.entries[ply]?.note ?? "").text) ply--;
  if (ply > 0) jump(ply);
};
el("replayNext").onclick = () => (index >= replayEnd() ? exitReplay() : jump(index + 1));
window.addEventListener("message", ({ source, data }) => {
  if (source !== window.parent) return;
  if (data?.type === "tempo:replay-host") {
    document.querySelector("main").toggleAttribute("data-replay-host", data.active === true);
  } else if (replaying && data?.type === "tempo:replay-control") {
    if (data.action === "exit") exitReplay();
    else if (data.action === "back") el("replayBack").click();
    else if (data.action === "next") el("replayNext").click();
    else if (data.action === "reference") {
      replayReference =
        typeof data.target === "string" &&
        /^(?:[a-h][1-8]|file-[a-h]|mark-\d{1,2})$/.test(data.target)
          ? data.target
          : null;
      renderBoard();
    }
  }
});
let publishedReplay = false;
document.addEventListener("keydown", (event) => {
  if (replaying && event.key === "Escape") exitReplay();
});

function renderControls() {
  syncReviewButton();
  setReviewStatus(reviewStatus);
  el("replay").hidden = replaying || editing || replayEnd() < 1;
  el("replayCard").hidden =
    !replaying || (index < replayEnd() && !noteReferences(review?.entries[index]?.note ?? "").text);
  document.querySelector("main").toggleAttribute("data-replay", replaying);
  renderTimeline(editing ? null : review, line, index, root);
  if (replaying) {
    const whiteMoved = game.turn() === "b";
    const moveNumber = game.moveNumber() - Number(!whiteMoved);
    el("replayMove").textContent = moveNumber + (whiteMoved ? ". " : "... ") + line[index - 1];
    const lesson = replayLesson(review.entries[index]?.note ?? "", review.entries[index]?.marks);
    const focus = (target) => {
      replayReference = target;
      renderBoard();
    };
    renderNote(el("replayNote"), lesson.summary, focus);
    el("replayDetails").hidden = !lesson.hasMore;
    if (lesson.hasMore) renderNote(el("replayFullNote"), lesson, focus);
    el("replayBack").disabled = !review.entries
      .slice(1, index)
      .some((entry) => noteReferences(entry.note).text);
    el("replayNext").textContent = index >= replayEnd() ? "Done" : "Next";
    if (window.parent !== window) {
      publishedReplay = true;
      window.parent.postMessage(
        {
          type: "tempo:replay-step",
          step: {
            move: el("replayMove").textContent,
            ply: index,
            total: replayEnd(),
            summary: lesson.summary.text ? lesson.summary.parts : [],
            details: lesson.hasMore ? lesson.parts : [],
            canGoBack: !el("replayBack").disabled,
          },
        },
        "*",
      );
    }
  } else if (publishedReplay) {
    publishedReplay = false;
    window.parent.postMessage({ type: "tempo:replay-step", step: null }, "*");
  }
  el("setupPane").hidden = !editing;
  el("turn").textContent = editing
    ? "Position setup"
    : game.isCheckmate()
      ? "Checkmate"
      : game.isDraw()
        ? "Draw"
        : (game.turn() === "w" ? "White to move" : "Black to move") +
          (game.isCheck() ? " · Check" : "");
  el("position").textContent = editing ? "" : index + " / " + line.length;
  el("players").textContent = editing ? "" : players;
  el("scoreTitle").textContent = opening || "Moves";
  const moves = el("moves");
  const previousScroll = moves.scrollTop;
  moves.replaceChildren();
  if (!line.length || editing) {
    const empty = document.createElement("p");
    empty.textContent = "Moves will appear here.";
    moves.append(empty);
  } else {
    const [, side, , , , number] = root.split(" ");
    const firstPly = (Number(number) - 1) * 2 + Number(side === "b");
    let row;
    line.forEach((san, i) => {
      const ply = firstPly + i;
      if (i === 0 || ply % 2 === 0) {
        row = document.createElement("div");
        row.className = "move-row";
        const label = document.createElement("span");
        label.textContent = Math.floor(ply / 2) + 1 + ".";
        row.append(label);
        if (ply % 2) row.append(document.createElement("span"));
        moves.append(row);
      }
      const move = button(san, () => jump(i + 1));
      if (index === i + 1) move.setAttribute("aria-current", "step");
      const note = review?.entries[i + 1]?.note;
      if (note) {
        const cell = document.createElement("div");
        cell.className = "annotated-move";
        const icon = document.createElement("button");
        icon.type = "button";
        icon.className = "note-icon";
        icon.textContent = "ⓘ";
        icon.setAttribute("aria-label", "Analysis note for " + san);
        const tip = document.createElement("span");
        tip.id = "move-note-" + i;
        tip.className = "move-tooltip";
        tip.setAttribute("role", "tooltip");
        const annotatedNote = noteReferences(note, review.entries[i + 1].marks);
        renderNote(tip, annotatedNote);
        icon.setAttribute("aria-describedby", tip.id);
        const positionTip = () => {
          const anchor = icon.getBoundingClientRect();
          tip.style.left =
            Math.max(
              4,
              Math.min(anchor.right - tip.offsetWidth, window.innerWidth - tip.offsetWidth - 4),
            ) + "px";
          tip.style.top =
            (anchor.top > tip.offsetHeight + 6
              ? anchor.top - tip.offsetHeight - 4
              : anchor.bottom + 4) + "px";
        };
        icon.onmouseenter = icon.onfocus = () => {
          positionTip();
          if (!replaying) {
            previewNote = i + 1 === index ? annotatedNote : null;
            renderBoard();
          }
        };
        icon.onmouseleave = icon.onblur = () => {
          if (previewNote === annotatedNote && !icon.matches(":hover, :focus")) {
            previewNote = null;
            renderBoard();
          }
        };
        cell.append(move, icon, tip);
        row.append(cell);
      } else row.append(move);
    });
    moves.scrollTop = index === 0 ? 0 : previousScroll;
    const active = moves.querySelector('[aria-current="step"]');
    if (active) {
      const activeRow = active.closest(".move-row");
      const top = activeRow.offsetTop;
      const bottom = top + activeRow.offsetHeight;
      if (top < moves.scrollTop) moves.scrollTop = top;
      else if (bottom > moves.scrollTop + moves.clientHeight)
        moves.scrollTop = bottom - moves.clientHeight;
    }
  }
  el("first").disabled = el("back").disabled = editing || index === 0;
  el("last").disabled = el("next").disabled = editing || index === line.length;
  const play = el("play");
  play.disabled = editing || line.length === 0;
  play.title = playback === null ? "Play" : "Pause";
  play.setAttribute("aria-label", play.title);
  play.setAttribute("aria-pressed", String(playback !== null));
  el("erase").classList.toggle("active", !brush);
}
el("play").onclick = () => {
  if (playback !== null) {
    stopPlayback();
  } else {
    if (index === line.length) jump(0);
    playback = setInterval(() => jump(index + 1, true), 1000);
  }
  render();
};
el("actions").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    el("actions").open = false;
    el("actions").querySelector("summary").focus();
  }
});
document.addEventListener("pointerdown", (event) => {
  if (!el("actions").contains(event.target)) el("actions").open = false;
});
el("flip").onclick = () => {
  flipped = !flipped;
  el("actions").open = false;
  render();
};
let wheelDistance = 0;
let lastWheelTime = 0;
let lastWheelStep = -Infinity;
el("board").addEventListener(
  "wheel",
  (event) => {
    if (
      editing ||
      !line.length ||
      event.ctrlKey ||
      event.metaKey ||
      event.buttons ||
      !event.deltaY ||
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
    )
      return;
    event.preventDefault();
    const now = performance.now();
    const delta = event.deltaY;
    if (now - lastWheelTime > 180 || Math.sign(delta) !== Math.sign(wheelDistance))
      wheelDistance = 0;
    lastWheelTime = now;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL) {
      wheelDistance += delta;
      if (Math.abs(wheelDistance) < 36 || now - lastWheelStep < 90) return;
    }
    wheelDistance = 0;
    lastWheelStep = now;
    const next = Math.max(0, Math.min(line.length, index + Math.sign(delta)));
    if (next !== index) jump(next);
  },
  { passive: false },
);
el("first").onclick = () => jump(0);
el("back").onclick = () => jump(index - 1);
el("next").onclick = () => jump(index + 1);
el("last").onclick = () => jump(line.length);
el("erase").onclick = () => {
  brush = "";
  render();
};
el("start").onclick = () => {
  const fen = setupPosition() + " " + el("color").value + " - - 0 1";
  if (!validateFen(fen).ok) {
    el("notice").textContent = "Each side needs one king. Pawns must be on ranks 2 through 7.";
    return;
  }
  root = fen;
  line = [];
  userPlies = [];
  review = undefined;
  players = "";
  opening = "";
  editing = false;
  el("notice").textContent = "";
  jump(0);
};
el("load").onclick = () => {
  try {
    if (!el("pgn").value.trim()) throw Error();
    importGame(el("pgn").value);
    el("importer").open = false;
    el("actions").open = false;
    el("notice").textContent = "";
  } catch {
    el("notice").textContent = "Could not read the PGN.";
  }
};
const encoded = JSON.parse(el("initial").textContent);
const seed = encoded
  ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))))
  : null;
el("color").onchange = saveBoard;
try {
  if (Array.isArray(seed?.line)) {
    root = seed.root;
    line = seed.line;
    userPlies = seed.userPlies;
    review = seed.review;
    players = seed.players;
    opening = seed.opening;
    jump(line.length);
  } else if (seed?.pgn) {
    importGame(seed.pgn, seed.notes);
  } else if (seed?.empty) {
    editing = true;
    setup = seed.setup ?? {};
    el("color").value = seed.turn ?? "w";
  }
  initialized = true;
  saveBoard();
} catch {
  el("notice").textContent = "Could not read the board position.";
}
render();
