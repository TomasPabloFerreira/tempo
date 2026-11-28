import { Chess, DEFAULT_POSITION, validateFen } from "chess.js";
import React from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { Chessboard, ChessboardProvider, SparePiece } from "react-chessboard";

const el = (id) => document.getElementById(id);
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
    : { root, line, players, opening, userPlies };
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

function jump(n, autoplay = false) {
  if (!autoplay || n === line.length) stopPlayback();
  game = new Chess(root);
  for (const move of line.slice(0, n)) game.move(move);
  index = n;
  selected = null;
  render();
  saveBoard();
}
function importGame(pgn) {
  const imported = new Chess();
  imported.loadPgn(pgn);
  const headers = imported.getHeaders();
  root = headers.FEN || DEFAULT_POSITION;
  line = imported.history();
  userPlies = [];
  opening = [headers.Opening, headers.Variation]
    .filter((value) => value && value !== "?")
    .join(" · ");
  players = [headers.White, headers.Black].filter((name) => name && name !== "?").join(" · ");
  editing = false;
  jump(line.length);
}
async function pick(square) {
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
      game.move(move.san);
      if (line[index] !== move.san) {
        line.splice(index, line.length - index, move.san);
        if (userPlies) userPlies = [...userPlies.filter((ply) => ply <= index), index + 1];
      }
      index++;
      saveBoard();
      selected = null;
    } else
      selected = selected !== square && game.get(square)?.color === game.turn() ? square : null;
  }
  render();
}
function button(text, action) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = action;
  return b;
}
function render() {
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
          "radial-gradient(circle,var(--board-primary) 17%,#ffffffb3 18% 21%,transparent 22%)",
      };
    }
  }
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
    allowAutoScroll: false,
    canDragPiece: ({ piece }) => editing || piece.pieceType[0] === game.turn(),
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
      row.append(move);
    });
    moves.scrollTop = index === 0 ? 0 : previousScroll;
    const active = moves.querySelector('[aria-current="step"]');
    if (active) {
      const top = active.parentElement.offsetTop;
      const bottom = top + active.parentElement.offsetHeight;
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
el("board").addEventListener("wheel", (event) => {
  if (editing || !line.length || event.ctrlKey || event.metaKey || event.buttons || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  event.preventDefault();
  const now = performance.now();
  const delta = event.deltaY;
  if (now - lastWheelTime > 180 || Math.sign(delta) !== Math.sign(wheelDistance)) wheelDistance = 0;
  lastWheelTime = now;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL) {
    wheelDistance += delta;
    if (Math.abs(wheelDistance) < 36 || now - lastWheelStep < 90) return;
  }
  wheelDistance = 0;
  lastWheelStep = now;
  const next = Math.max(0, Math.min(line.length, index + Math.sign(delta)));
  if (next !== index) jump(next);
}, {passive:false});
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
    players = seed.players;
    opening = seed.opening;
    jump(line.length);
  } else if (seed?.pgn) {
    importGame(seed.pgn);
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
