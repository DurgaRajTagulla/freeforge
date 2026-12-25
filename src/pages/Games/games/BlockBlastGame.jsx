import { useState, useRef, useEffect, useCallback } from 'react';
import {
  RotateCcw, Trophy, Pause, Play,
  ArrowLeft, ArrowRight, ArrowDown, RotateCw, ChevronsDown,
} from 'lucide-react';
import { sounds } from './sound';
import SoundToggle from './SoundToggle';
import './Games.css';

const GRID_COLS = 10;
const GRID_ROWS = 12;
const STORAGE_KEY = 'freeforge_blockblast_high';
const COLORS = ['#f97316', '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];

const SHAPE_DEFS = [
  // Single block
  { id: '1x1', cells: [[0, 0]], weight: 4 },
  // Lines
  { id: 'h2', cells: [[0, 0], [0, 1]], weight: 5 },
  { id: 'v2', cells: [[0, 0], [1, 0]], weight: 5 },
  { id: 'h3', cells: [[0, 0], [0, 1], [0, 2]], weight: 4 },
  { id: 'v3', cells: [[0, 0], [1, 0], [2, 0]], weight: 4 },
  { id: 'h4', cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 2 },
  { id: 'v4', cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 2 },
  // Squares & rectangles
  { id: '2x2', cells: [[0, 0], [0, 1], [1, 0], [1, 1]], weight: 4 },
  { id: '3x3', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 1 },
  { id: 'r2x3', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], weight: 1 },
  { id: 'r3x2', cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], weight: 1 },
  // Corner triominoes (L of 3)
  { id: 'c3a', cells: [[0, 0], [1, 0], [1, 1]], weight: 4 },
  { id: 'c3b', cells: [[0, 1], [1, 0], [1, 1]], weight: 4 },
  { id: 'c3c', cells: [[0, 0], [0, 1], [1, 0]], weight: 4 },
  { id: 'c3d', cells: [[0, 0], [0, 1], [1, 1]], weight: 4 },
  // L / J tetrominoes (8 orientations)
  { id: 'L4a', cells: [[0, 0], [1, 0], [2, 0], [2, 1]], weight: 2 },
  { id: 'L4b', cells: [[0, 0], [1, 0], [2, 0], [0, 1]], weight: 2 },
  { id: 'L4c', cells: [[0, 1], [1, 1], [2, 1], [0, 0]], weight: 2 },
  { id: 'L4d', cells: [[0, 1], [1, 1], [2, 1], [2, 0]], weight: 2 },
  { id: 'L4e', cells: [[0, 0], [0, 1], [0, 2], [1, 0]], weight: 2 },
  { id: 'L4f', cells: [[0, 0], [0, 1], [0, 2], [1, 2]], weight: 2 },
  { id: 'L4g', cells: [[0, 0], [1, 0], [1, 1], [1, 2]], weight: 2 },
  { id: 'L4h', cells: [[0, 2], [1, 0], [1, 1], [1, 2]], weight: 2 },
  // T tetrominoes (4 orientations)
  { id: 'T4a', cells: [[0, 1], [1, 0], [1, 1], [1, 2]], weight: 2 },
  { id: 'T4b', cells: [[0, 0], [1, 0], [1, 1], [2, 0]], weight: 2 },
  { id: 'T4c', cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 2 },
  { id: 'T4d', cells: [[0, 1], [1, 0], [1, 1], [2, 1]], weight: 2 },
  // S / Z tetrominoes
  { id: 'S4', cells: [[0, 1], [0, 2], [1, 0], [1, 1]], weight: 2 },
  { id: 'Z4', cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 2 },
  // Bigger pieces
  { id: 'L5a', cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], weight: 1 },
  { id: 'L5b', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], weight: 1 },
  { id: 'plus', cells: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]], weight: 1 },
];

function normalize(def) {
  const minR = Math.min(...def.cells.map(([r]) => r));
  const minC = Math.min(...def.cells.map(([, c]) => c));
  const cells = def.cells.map(([r, c]) => [r - minR, c - minC]);
  const height = Math.max(...cells.map(([r]) => r)) + 1;
  const width = Math.max(...cells.map(([, c]) => c)) + 1;
  return { id: def.id, cells, width, height, weight: def.weight };
}

const SHAPES = SHAPE_DEFS.map(normalize);

function emptyBoard() {
  return Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(null));
}

function applyGravity(board) {
  const out = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(null));
  for (let c = 0; c < GRID_COLS; c++) {
    let writeRow = GRID_ROWS - 1;
    for (let r = GRID_ROWS - 1; r >= 0; r--) {
      if (board[r][c]) out[writeRow--][c] = board[r][c];
    }
  }
  return out;
}

function getHighScore() {
  try { return parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10) || 0; } catch { return 0; }
}

function fits(board, piece, row, col) {
  for (const [dr, dc] of piece.cells) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || r >= GRID_ROWS || c < 0 || c >= GRID_COLS) return false;
    if (board[r][c]) return false;
  }
  return true;
}

let pieceUid = 0;

function pickTemplate() {
  const total = SHAPES.reduce((sum, s) => sum + s.weight, 0);
  let r = Math.random() * total;
  for (const shape of SHAPES) {
    r -= shape.weight;
    if (r <= 0) return shape;
  }
  return SHAPES[0];
}

function createFallingPiece() {
  const template = pickTemplate();
  return {
    uid: ++pieceUid,
    id: template.id,
    cells: template.cells,
    width: template.width,
    height: template.height,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    row: 0,
    col: Math.floor((GRID_COLS - template.width) / 2),
  };
}

function createNewGame() {
  const board = emptyBoard();
  const piece = createFallingPiece();
  return {
    board,
    piece,
    score: 0,
    lines: 0,
    paused: false,
    status: fits(board, piece, piece.row, piece.col) ? 'playing' : 'gameover',
  };
}

function rotatePiece(piece) {
  const rotatedCells = piece.cells.map(([r, c]) => [c, piece.height - 1 - r]);
  const minR = Math.min(...rotatedCells.map(([r]) => r));
  const minC = Math.min(...rotatedCells.map(([, c]) => c));
  const cells = rotatedCells.map(([r, c]) => [r - minR, c - minC]);
  const height = Math.max(...cells.map(([r]) => r)) + 1;
  const width = Math.max(...cells.map(([, c]) => c)) + 1;
  return { ...piece, cells, width, height };
}

const levelForLines = (lines) => 1 + Math.floor(lines / 4);
const speedForLevel = (level) => Math.max(160, 1000 - (level - 1) * 65);

export default function BlockBlastGame() {
  const [game, setGame] = useState(() => createNewGame());
  const [highScore, setHighScore] = useState(getHighScore);
  const gameRef = useRef(game);

  const commit = useCallback((next) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  const lockAndSpawn = useCallback((g) => {
    const piece = g.piece;
    if (!piece) return;

    let nextBoard = g.board.map(r => [...r]);
    for (const [dr, dc] of piece.cells) {
      const r = piece.row + dr;
      const c = piece.col + dc;
      if (r >= 0 && r < GRID_ROWS && c >= 0 && c < GRID_COLS) nextBoard[r][c] = piece.color;
    }

    // Find full rows and columns
    const fullRows = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      if (nextBoard[r].every(Boolean)) fullRows.push(r);
    }
    const fullCols = [];
    for (let c = 0; c < GRID_COLS; c++) {
      let full = true;
      for (let r = 0; r < GRID_ROWS; r++) {
        if (!nextBoard[r][c]) { full = false; break; }
      }
      if (full) fullCols.push(c);
    }

    // Clear full rows and columns
    for (const r of fullRows) {
      for (let c = 0; c < GRID_COLS; c++) nextBoard[r][c] = null;
    }
    for (const c of fullCols) {
      for (let r = 0; r < GRID_ROWS; r++) nextBoard[r][c] = null;
    }

    const linesCleared = fullRows.length + fullCols.length;
    // Let remaining blocks fall down to fill gaps after a clear
    if (linesCleared > 0) nextBoard = applyGravity(nextBoard);

    const level = levelForLines(g.lines);
    let gained = piece.cells.length;
    if (linesCleared > 0) {
      gained += linesCleared * 10 * level + Math.max(0, linesCleared - 1) * 10;
      sounds.blockClear(linesCleared);
    } else {
      sounds.blockPlace();
    }

    const nextScore = g.score + gained;
    const nextLines = g.lines + linesCleared;
    const nextPiece = createFallingPiece();
    const canSpawn = fits(nextBoard, nextPiece, nextPiece.row, nextPiece.col);

    const next = {
      board: nextBoard,
      piece: canSpawn ? nextPiece : null,
      score: nextScore,
      lines: nextLines,
      paused: false,
      status: canSpawn ? 'playing' : 'gameover',
    };

    if (nextScore > getHighScore()) {
      try { localStorage.setItem(STORAGE_KEY, String(nextScore)); } catch { /* ignore */ }
      setHighScore(nextScore);
    }
    if (!canSpawn) sounds.lose(0.25);

    commit(next);
  }, [commit]);

  const stepDown = useCallback(() => {
    const g = gameRef.current;
    if (g.status !== 'playing' || g.paused || !g.piece) return;
    const p = g.piece;
    if (fits(g.board, p, p.row + 1, p.col)) {
      commit({ ...g, piece: { ...p, row: p.row + 1 } });
    } else {
      lockAndSpawn(g);
    }
  }, [commit, lockAndSpawn]);

  const move = useCallback((dc) => {
    const g = gameRef.current;
    if (g.status !== 'playing' || g.paused || !g.piece) return;
    const p = g.piece;
    if (fits(g.board, p, p.row, p.col + dc)) {
      commit({ ...g, piece: { ...p, col: p.col + dc } });
      sounds.blockMove();
    }
  }, [commit]);

  const rotate = useCallback(() => {
    const g = gameRef.current;
    if (g.status !== 'playing' || g.paused || !g.piece) return;
    const p = g.piece;
    const rotated = rotatePiece(p);
    const kicks = [
      [0, 0], [0, -1], [0, 1], [0, -2], [0, 2],
      [-1, 0], [1, 0], [-1, -1], [-1, 1],
    ];
    for (const [dr, dc] of kicks) {
      const nr = p.row + dr;
      const nc = p.col + dc;
      if (nr < 0) continue;
      if (fits(g.board, rotated, nr, nc)) {
        commit({ ...g, piece: { ...rotated, row: nr, col: nc } });
        sounds.blockRotate();
        return;
      }
    }
  }, [commit]);

  const hardDrop = useCallback(() => {
    const g = gameRef.current;
    if (g.status !== 'playing' || g.paused || !g.piece) return;
    const p = g.piece;
    let row = p.row;
    while (fits(g.board, p, row + 1, p.col)) row++;
    lockAndSpawn({ ...g, piece: { ...p, row } });
  }, [lockAndSpawn]);

  const togglePause = useCallback(() => {
    const g = gameRef.current;
    if (g.status !== 'playing') return;
    commit({ ...g, paused: !g.paused });
    sounds.click();
  }, [commit]);

  const resetGame = useCallback(() => {
    sounds.start();
    const fresh = createNewGame();
    gameRef.current = fresh;
    setGame(fresh);
  }, []);

  const level = levelForLines(game.lines);

  // Gravity — pieces fall automatically
  useEffect(() => {
    if (game.status !== 'playing' || game.paused) return;
    const id = setInterval(() => stepDown(), speedForLevel(level));
    return () => clearInterval(id);
  }, [game.status, game.paused, level, stepDown]);

  // Keyboard controls
  useEffect(() => {
    const handleKey = (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) e.preventDefault();
      if (e.repeat && ['ArrowUp', 'w', 'W', 'x', 'X', ' ', 'p', 'P', 'Escape'].includes(e.key)) return;

      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') move(-1);
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') move(1);
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') stepDown();
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === 'x' || e.key === 'X') rotate();
      else if (e.key === ' ') hardDrop();
      else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') togglePause();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [move, rotate, stepDown, hardDrop, togglePause]);

  const { board, piece, score, paused, status } = game;

  // Active falling piece + landing ghost preview
  const activeCells = new Map();
  const ghostCells = new Set();
  if (piece && status === 'playing') {
    for (const [dr, dc] of piece.cells) {
      activeCells.set(`${piece.row + dr},${piece.col + dc}`, piece.color);
    }
    let ghostRow = piece.row;
    while (fits(board, piece, ghostRow + 1, piece.col)) ghostRow++;
    if (ghostRow > piece.row) {
      for (const [dr, dc] of piece.cells) {
        ghostCells.add(`${ghostRow + dr},${piece.col + dc}`);
      }
    }
  }

  return (
    <div className="game-container block-blast-game">
      <div className="game-header">
        <h2 className="game-title">Block Blast!</h2>
        <div className="game-controls">
          <span className="game-score">Score: {score}</span>
          <span className="game-high-score"><Trophy size={14} /> Best: {highScore}</span>
          <SoundToggle />
          <button
            type="button"
            className="game-icon-btn"
            onClick={togglePause}
            disabled={status !== 'playing'}
            title={paused ? 'Resume' : 'Pause'}
            aria-label={paused ? 'Resume' : 'Pause'}
            tabIndex={-1}
          >
            {paused ? <Play size={18} /> : <Pause size={18} />}
          </button>
          <button type="button" className="game-icon-btn" onClick={resetGame} title="New game" aria-label="New game" tabIndex={-1}><RotateCcw size={18} /></button>
        </div>
      </div>

      <div className="bb-board-wrap">
        <div className="bb-board">
          {board.map((row, r) => row.map((color, c) => {
            const key = `${r},${c}`;
            const activeColor = activeCells.get(key);
            const isGhost = !activeColor && ghostCells.has(key);
            return (
              <div
                key={key}
                className={`bb-cell ${color ? 'filled' : ''} ${activeColor ? 'active' : ''} ${isGhost ? 'ghost' : ''}`}
              >
                {color && <span className="bb-block" style={{ backgroundColor: color }} />}
                {activeColor && <span className="bb-block bb-active-block" style={{ backgroundColor: activeColor }} />}
                {isGhost && <span className="bb-ghost-block" />}
              </div>
            );
          }))}
        </div>

        {paused && status === 'playing' && (
          <div className="game-overlay bb-overlay">
            <h3>Paused</h3>
            <p>Press P or Esc to resume</p>
            <button type="button" className="game-start-btn" onClick={togglePause} tabIndex={-1}>
              <Play size={16} /> Resume
            </button>
          </div>
        )}

        {status === 'gameover' && (
          <div className="game-overlay bb-overlay">
            <h3>Game Over!</h3>
            <p>Score: {score} · Best: {highScore}</p>
            <button type="button" className="game-start-btn" onClick={resetGame} tabIndex={-1}>
              <RotateCcw size={16} /> Play Again
            </button>
          </div>
        )}
      </div>

      <div className="bb-controls">
        <button type="button" className="bb-ctrl-btn" onClick={() => move(-1)} aria-label="Move left" title="Move left" tabIndex={-1}>
          <ArrowLeft size={20} />
        </button>
        <button type="button" className="bb-ctrl-btn" onClick={rotate} aria-label="Rotate" title="Rotate" tabIndex={-1}>
          <RotateCw size={20} />
        </button>
        <button type="button" className="bb-ctrl-btn" onClick={() => move(1)} aria-label="Move right" title="Move right" tabIndex={-1}>
          <ArrowRight size={20} />
        </button>
        <button type="button" className="bb-ctrl-btn" onClick={stepDown} aria-label="Move down" title="Move down" tabIndex={-1}>
          <ArrowDown size={20} />
        </button>
        <button type="button" className="bb-ctrl-btn bb-ctrl-drop" onClick={hardDrop} aria-label="Hard drop" title="Hard drop" tabIndex={-1}>
          <ChevronsDown size={20} />
        </button>
      </div>

      <div className="game-info">
        <p>Level {level} · ← → move · ↑ rotate · ↓ soft drop · Space hard drop</p>
        <p>Fill a complete row or column to clear it</p>
      </div>
    </div>
  );
}
