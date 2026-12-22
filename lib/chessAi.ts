/**
 * Lightweight chess AI: negamax with alpha-beta pruning, quiescence search
 * on captures and a material + piece-square-table evaluation.
 */

import { generateLegalMoves, isInCheck, makeMove } from './chess';
import type { Move, PieceType, Position } from './chess';

export type Difficulty = 'easy' | 'medium' | 'hard';

const MATE = 100000;

const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Tables are written with rank 8 on the first row and from White's perspective.
const PAWN_TABLE = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_TABLE = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_TABLE = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_TABLE = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_TABLE = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MIDDLE_TABLE = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const KING_END_TABLE = [
  -50, -30, -30, -30, -30, -30, -30, -50,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const TABLES: Record<Exclude<PieceType, 'k'>, number[]> = {
  p: PAWN_TABLE,
  n: KNIGHT_TABLE,
  b: BISHOP_TABLE,
  r: ROOK_TABLE,
  q: QUEEN_TABLE,
};

/** Static evaluation in centipawns from White's perspective. */
export function evaluateWhite(pos: Position): number {
  const board = pos.board;
  let score = 0;
  let phaseMaterial = 0;

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece) continue;
    const type = piece.toLowerCase() as PieceType;
    if (type !== 'p' && type !== 'k') phaseMaterial += PIECE_VALUES[type];
  }
  const endgame = phaseMaterial <= 2600;

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece) continue;
    const type = piece.toLowerCase() as PieceType;
    const isWhite = piece === piece.toUpperCase();
    const table = type === 'k' ? (endgame ? KING_END_TABLE : KING_MIDDLE_TABLE) : TABLES[type];
    const index = isWhite ? sq : sq ^ 56;
    const value = PIECE_VALUES[type] + table[index];
    score += isWhite ? value : -value;
  }
  return score;
}

function evaluateForTurn(pos: Position): number {
  const white = evaluateWhite(pos);
  return pos.turn === 'w' ? white : -white;
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured.toLowerCase() as PieceType] - PIECE_VALUES[move.piece.toLowerCase() as PieceType];
  }
  if (move.promotion) score += 800 + PIECE_VALUES[move.promotion];
  if (move.castle) score += 60;
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves
    .map((move) => ({ move, score: moveOrderScore(move) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.move);
}

function quiesce(pos: Position, alpha: number, beta: number, ply: number, qdepth: number): number {
  const inCheck = isInCheck(pos, pos.turn);
  const legal = generateLegalMoves(pos);
  if (legal.length === 0) {
    return inCheck ? -(MATE - ply) : 0;
  }

  const standPat = evaluateForTurn(pos);
  if (!inCheck) {
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
  }

  if (qdepth >= 4 || ply >= 28) {
    return inCheck ? standPat : alpha;
  }

  const tactical = legal.filter((move) => inCheck || Boolean(move.captured) || Boolean(move.promotion));
  if (tactical.length === 0) return standPat;

  const ordered = orderMoves(tactical);
  let best = -Infinity;
  for (let i = 0; i < ordered.length; i++) {
    const score = -quiesce(makeMove(pos, ordered[i]), -beta, -alpha, ply + 1, qdepth + 1);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best === -Infinity ? standPat : best;
}

function negamax(pos: Position, depth: number, alpha: number, beta: number, ply: number): number {
  const legal = generateLegalMoves(pos);
  if (legal.length === 0) {
    return isInCheck(pos, pos.turn) ? -(MATE - ply) : 0;
  }
  if (depth <= 0) {
    return quiesce(pos, alpha, beta, ply, 0);
  }

  const ordered = orderMoves(legal);
  let best = -Infinity;
  for (let i = 0; i < ordered.length; i++) {
    const score = -negamax(makeMove(pos, ordered[i]), depth - 1, -beta, -alpha, ply + 1);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

interface ScoredMove {
  move: Move;
  score: number;
}

function rankMoves(pos: Position, moves: Move[], depth: number, noise: number): ScoredMove[] {
  const ordered = orderMoves(moves);
  const scored: ScoredMove[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const move = ordered[i];
    const next = makeMove(pos, move);
    let score: number;
    if (depth <= 1) {
      score = -quiesce(next, -Infinity, Infinity, 1, 0);
    } else {
      score = -negamax(next, depth - 1, -Infinity, Infinity, 1);
    }
    if (noise > 0) score += Math.random() * noise - noise / 2;
    scored.push({ move, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Picks a legal move for the side to move.
 * easy: shallow with randomness, medium: 2-ply search, hard: 3-ply search with quiescence.
 */
export function chooseAiMove(pos: Position, difficulty: Difficulty): Move | null {
  const legal = generateLegalMoves(pos);
  if (legal.length === 0) return null;

  if (difficulty === 'easy') {
    const ranked = rankMoves(pos, legal, 1, 60);
    // Mostly play a reasonable move, occasionally a random legal one for variety.
    if (Math.random() < 0.15) {
      return legal[Math.floor(Math.random() * legal.length)];
    }
    const top = ranked.slice(0, Math.min(3, ranked.length));
    return top[Math.floor(Math.random() * top.length)].move;
  }

  if (difficulty === 'medium') {
    const ranked = rankMoves(pos, legal, 2, 0);
    return ranked[0].move;
  }

  // Hard: root alpha-beta over a 3-ply search with quiescence.
  const ordered = orderMoves(legal);
  let alpha = -Infinity;
  let bestMove = ordered[0];
  let bestScore = -Infinity;
  for (let i = 0; i < ordered.length; i++) {
    const score = -negamax(makeMove(pos, ordered[i]), 2, -Infinity, -alpha, 1);
    if (score > bestScore) {
      bestScore = score;
      bestMove = ordered[i];
    }
    if (score > alpha) alpha = score;
  }
  return bestMove;
}
