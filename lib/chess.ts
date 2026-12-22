/**
 * Pure TypeScript chess rules engine.
 *
 * Board indexing follows FEN order: index 0 = a8, index 7 = h8,
 * index 56 = a1, index 63 = h1.
 * Pieces are single characters: uppercase = white (PNBRQK), lowercase = black (pnbrqk).
 */

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Position {
  board: string[];
  turn: Color;
  /** Subset of "KQkq" describing remaining castling rights. */
  castling: string;
  /** En passant target square index, or null. */
  ep: number | null;
  halfmove: number;
  fullmove: number;
}

export interface Move {
  from: number;
  to: number;
  piece: string;
  captured?: string;
  promotion?: PieceType;
  enPassant?: boolean;
  castle?: 'k' | 'q';
}

export type GameEndReason =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'fifty-move'
  | 'threefold'
  | 'insufficient-material';

export interface GameStatus {
  over: boolean;
  inCheck: boolean;
  winner: Color | null;
  reason: GameEndReason;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const KNIGHT_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

const KING_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

const BISHOP_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ROOK_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function pieceColor(piece: string): Color | null {
  if (!piece) return null;
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

export function squareName(sq: number): string {
  return 'abcdefgh'.charAt(sq & 7) + String(8 - (sq >> 3));
}

export function squareIndex(name: string): number {
  const file = 'abcdefgh'.indexOf(name.charAt(0).toLowerCase());
  const rank = Number(name.charAt(1));
  if (file < 0 || !rank || rank < 1 || rank > 8) return -1;
  return (8 - rank) * 8 + file;
}

export function fromFen(fen: string): Position {
  const parts = fen.trim().split(/\s+/);
  const board: string[] = new Array(64).fill('');
  const rows = parts[0].split('/');
  for (let r = 0; r < 8; r++) {
    let file = 0;
    const row = rows[r] ?? '';
    for (let i = 0; i < row.length; i++) {
      const ch = row.charAt(i);
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
      } else if (file < 8) {
        board[r * 8 + file] = ch;
        file++;
      }
    }
  }

  return {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling: parts[2] && parts[2] !== '-' ? parts[2] : '',
    ep: parts[3] && parts[3] !== '-' ? squareIndex(parts[3]) : null,
    halfmove: parts[4] ? Number(parts[4]) || 0 : 0,
    fullmove: parts[5] ? Number(parts[5]) || 1 : 1,
  };
}

export function toFen(pos: Position): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = pos.board[r * 8 + f];
      if (!piece) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += piece;
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  return [
    rows.join('/'),
    pos.turn,
    pos.castling || '-',
    pos.ep === null ? '-' : squareName(pos.ep),
    String(pos.halfmove),
    String(pos.fullmove),
  ].join(' ');
}

export function initialPosition(): Position {
  return fromFen(START_FEN);
}

export function clonePosition(pos: Position): Position {
  return {
    board: pos.board.slice(),
    turn: pos.turn,
    castling: pos.castling,
    ep: pos.ep,
    halfmove: pos.halfmove,
    fullmove: pos.fullmove,
  };
}

export function findKing(board: string[], color: Color): number {
  const king = color === 'w' ? 'K' : 'k';
  for (let i = 0; i < 64; i++) {
    if (board[i] === king) return i;
  }
  return -1;
}

/** Returns true if `sq` is attacked by any piece of color `by`. */
export function isSquareAttacked(board: string[], sq: number, by: Color): boolean {
  if (sq < 0 || sq > 63) return false;
  const f = sq & 7;
  const r = sq >> 3;

  // Pawn attacks: a pawn of color `by` attacks diagonally forward into `sq`.
  const pawnRank = by === 'w' ? r + 1 : r - 1;
  if (pawnRank >= 0 && pawnRank < 8) {
    const pawn = by === 'w' ? 'P' : 'p';
    if (f > 0 && board[pawnRank * 8 + f - 1] === pawn) return true;
    if (f < 7 && board[pawnRank * 8 + f + 1] === pawn) return true;
  }

  // Knights
  const knight = by === 'w' ? 'N' : 'n';
  for (let i = 0; i < KNIGHT_DELTAS.length; i++) {
    const nf = f + KNIGHT_DELTAS[i][0];
    const nr = r + KNIGHT_DELTAS[i][1];
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && board[nr * 8 + nf] === knight) {
      return true;
    }
  }

  // King
  const king = by === 'w' ? 'K' : 'k';
  for (let i = 0; i < KING_DELTAS.length; i++) {
    const kf = f + KING_DELTAS[i][0];
    const kr = r + KING_DELTAS[i][1];
    if (kf >= 0 && kf < 8 && kr >= 0 && kr < 8 && board[kr * 8 + kf] === king) {
      return true;
    }
  }

  const queen = by === 'w' ? 'Q' : 'q';
  const bishop = by === 'w' ? 'B' : 'b';
  const rook = by === 'w' ? 'R' : 'r';

  // Diagonal sliders
  for (let d = 0; d < BISHOP_DIRS.length; d++) {
    let nf = f + BISHOP_DIRS[d][0];
    let nr = r + BISHOP_DIRS[d][1];
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const piece = board[nr * 8 + nf];
      if (piece) {
        if (piece === bishop || piece === queen) return true;
        break;
      }
      nf += BISHOP_DIRS[d][0];
      nr += BISHOP_DIRS[d][1];
    }
  }

  // Orthogonal sliders
  for (let d = 0; d < ROOK_DIRS.length; d++) {
    let nf = f + ROOK_DIRS[d][0];
    let nr = r + ROOK_DIRS[d][1];
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const piece = board[nr * 8 + nf];
      if (piece) {
        if (piece === rook || piece === queen) return true;
        break;
      }
      nf += ROOK_DIRS[d][0];
      nr += ROOK_DIRS[d][1];
    }
  }

  return false;
}

export function isInCheck(pos: Position, color: Color = pos.turn): boolean {
  const kingSq = findKing(pos.board, color);
  if (kingSq === -1) return false;
  return isSquareAttacked(pos.board, kingSq, opposite(color));
}

function addPawnMove(
  moves: Move[],
  from: number,
  to: number,
  piece: string,
  promoRank: number,
  captured?: string,
): void {
  const base: Move = { from, to, piece };
  if (captured) base.captured = captured;
  if (to >> 3 === promoRank) {
    const promotions: PieceType[] = ['q', 'r', 'b', 'n'];
    for (let i = 0; i < promotions.length; i++) {
      moves.push({
        from,
        to,
        piece,
        captured: base.captured,
        promotion: promotions[i],
      });
    }
  } else {
    moves.push(base);
  }
}

function generatePseudoMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  const board = pos.board;
  const us = pos.turn;
  const them = opposite(us);
  const enemyKing = them === 'w' ? 'K' : 'k';

  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (!piece || pieceColor(piece) !== us) continue;
    const type = piece.toLowerCase() as PieceType;
    const f = from & 7;
    const r = from >> 3;

    if (type === 'p') {
      const dir = us === 'w' ? -1 : 1;
      const startRank = us === 'w' ? 6 : 1;
      const promoRank = us === 'w' ? 0 : 7;
      const oneRank = r + dir;

      if (oneRank >= 0 && oneRank < 8) {
        const one = oneRank * 8 + f;
        if (!board[one]) {
          addPawnMove(moves, from, one, piece, promoRank);
          const twoRank = r + dir * 2;
          if (r === startRank && !board[twoRank * 8 + f]) {
            moves.push({ from, to: twoRank * 8 + f, piece });
          }
        }
        for (let df = -1; df <= 1; df += 2) {
          const cf = f + df;
          if (cf < 0 || cf > 7) continue;
          const to = oneRank * 8 + cf;
          const target = board[to];
          if (target && pieceColor(target) === them && target !== enemyKing) {
            addPawnMove(moves, from, to, piece, promoRank, target);
          } else if (!target && pos.ep === to) {
            const capturedSq = to - dir * 8;
            const captured = board[capturedSq];
            if (captured && pieceColor(captured) === them) {
              moves.push({ from, to, piece, captured, enPassant: true });
            }
          }
        }
      }
      continue;
    }

    if (type === 'n') {
      for (let i = 0; i < KNIGHT_DELTAS.length; i++) {
        const nf = f + KNIGHT_DELTAS[i][0];
        const nr = r + KNIGHT_DELTAS[i][1];
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        const target = board[to];
        if (target && target === enemyKing) continue;
        if (!target) {
          moves.push({ from, to, piece });
        } else if (pieceColor(target) === them) {
          moves.push({ from, to, piece, captured: target });
        }
      }
      continue;
    }

    if (type === 'b' || type === 'r' || type === 'q') {
      const dirs = type === 'b' ? BISHOP_DIRS : type === 'r' ? ROOK_DIRS : BISHOP_DIRS.concat(ROOK_DIRS);
      for (let d = 0; d < dirs.length; d++) {
        let nf = f + dirs[d][0];
        let nr = r + dirs[d][1];
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          const to = nr * 8 + nf;
          const target = board[to];
          if (!target) {
            moves.push({ from, to, piece });
          } else {
            if (pieceColor(target) === them && target !== enemyKing) {
              moves.push({ from, to, piece, captured: target });
            }
            break;
          }
          nf += dirs[d][0];
          nr += dirs[d][1];
        }
      }
      continue;
    }

    if (type === 'k') {
      for (let i = 0; i < KING_DELTAS.length; i++) {
        const kf = f + KING_DELTAS[i][0];
        const kr = r + KING_DELTAS[i][1];
        if (kf < 0 || kf > 7 || kr < 0 || kr > 7) continue;
        const to = kr * 8 + kf;
        const target = board[to];
        if (target && (target === enemyKing || pieceColor(target) === us)) continue;
        if (!target) {
          moves.push({ from, to, piece });
        } else {
          moves.push({ from, to, piece, captured: target });
        }
      }

      // Castling: king must be on its home square and the path must be clear and safe.
      if (us === 'w' && from === 60) {
        if (
          pos.castling.indexOf('K') !== -1 &&
          board[63] === 'R' &&
          !board[62] &&
          !board[61] &&
          !isSquareAttacked(board, 60, them) &&
          !isSquareAttacked(board, 61, them) &&
          !isSquareAttacked(board, 62, them)
        ) {
          moves.push({ from, to: 62, piece, castle: 'k' });
        }
        if (
          pos.castling.indexOf('Q') !== -1 &&
          board[56] === 'R' &&
          !board[59] &&
          !board[58] &&
          !board[57] &&
          !isSquareAttacked(board, 60, them) &&
          !isSquareAttacked(board, 59, them) &&
          !isSquareAttacked(board, 58, them)
        ) {
          moves.push({ from, to: 58, piece, castle: 'q' });
        }
      } else if (us === 'b' && from === 4) {
        if (
          pos.castling.indexOf('k') !== -1 &&
          board[7] === 'r' &&
          !board[6] &&
          !board[5] &&
          !isSquareAttacked(board, 4, them) &&
          !isSquareAttacked(board, 5, them) &&
          !isSquareAttacked(board, 6, them)
        ) {
          moves.push({ from, to: 6, piece, castle: 'k' });
        }
        if (
          pos.castling.indexOf('q') !== -1 &&
          board[0] === 'r' &&
          !board[3] &&
          !board[2] &&
          !board[1] &&
          !isSquareAttacked(board, 4, them) &&
          !isSquareAttacked(board, 3, them) &&
          !isSquareAttacked(board, 2, them)
        ) {
          moves.push({ from, to: 2, piece, castle: 'q' });
        }
      }
    }
  }

  return moves;
}

/** Applies a move to a copy of the position, updating all chess state. */
export function makeMove(pos: Position, move: Move): Position {
  const next = clonePosition(pos);
  const board = next.board;
  const piece = board[move.from] || move.piece;
  const us = pieceColor(piece) ?? pos.turn;
  const type = piece.toLowerCase();
  board[move.from] = '';

  if (move.enPassant) {
    const capturedSq = move.to + (us === 'w' ? 8 : -8);
    board[capturedSq] = '';
  }

  board[move.to] = move.promotion
    ? us === 'w'
      ? move.promotion.toUpperCase()
      : move.promotion
    : piece;

  if (move.castle === 'k') {
    const rookFrom = us === 'w' ? 63 : 7;
    const rookTo = us === 'w' ? 61 : 5;
    board[rookTo] = board[rookFrom];
    board[rookFrom] = '';
  } else if (move.castle === 'q') {
    const rookFrom = us === 'w' ? 56 : 0;
    const rookTo = us === 'w' ? 59 : 3;
    board[rookTo] = board[rookFrom];
    board[rookFrom] = '';
  }

  let castling = pos.castling;
  if (piece === 'K') castling = castling.replace('K', '').replace('Q', '');
  if (piece === 'k') castling = castling.replace('k', '').replace('q', '');
  if (move.from === 63 || move.to === 63) castling = castling.replace('K', '');
  if (move.from === 56 || move.to === 56) castling = castling.replace('Q', '');
  if (move.from === 7 || move.to === 7) castling = castling.replace('k', '');
  if (move.from === 0 || move.to === 0) castling = castling.replace('q', '');
  next.castling = castling;

  let ep: number | null = null;
  if (type === 'p' && Math.abs(move.to - move.from) === 16) {
    ep = (move.from + move.to) / 2;
  }
  next.ep = ep;

  if (type === 'p' || move.captured) {
    next.halfmove = 0;
  } else {
    next.halfmove = pos.halfmove + 1;
  }

  if (pos.turn === 'b') next.fullmove = pos.fullmove + 1;
  next.turn = opposite(us);
  return next;
}

/** Generates all fully legal moves for the side to move. */
export function generateLegalMoves(pos: Position): Move[] {
  const us = pos.turn;
  const them = opposite(us);
  const pseudo = generatePseudoMoves(pos);
  const legal: Move[] = [];
  for (let i = 0; i < pseudo.length; i++) {
    const move = pseudo[i];
    const next = makeMove(pos, move);
    const kingSq = findKing(next.board, us);
    if (kingSq === -1 || !isSquareAttacked(next.board, kingSq, them)) {
      legal.push(move);
    }
  }
  return legal;
}

export function positionKey(pos: Position): string {
  return `${pos.board.join('')}|${pos.turn}|${pos.castling || '-'}|${pos.ep === null ? '-' : pos.ep}`;
}

export function uci(move: Move): string {
  return squareName(move.from) + squareName(move.to) + (move.promotion ?? '');
}

function insufficientMaterial(board: string[]): boolean {
  let knights = 0;
  let bishops = 0;
  let otherPieces = 0;
  const bishopSquareColors: [boolean, boolean] = [false, false];

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece) continue;
    const type = piece.toLowerCase();
    if (type === 'k') continue;
    if (type === 'n') {
      knights++;
    } else if (type === 'b') {
      bishops++;
      bishopSquareColors[(sq + (sq >> 3)) & 1] = true;
    } else {
      otherPieces++;
    }
  }

  if (otherPieces > 0) return false;
  if (knights === 0 && bishops === 0) return true; // K vs K
  if (knights + bishops === 1) return true; // K+minor vs K
  // Only bishops remain and every bishop travels on the same colored squares.
  if (knights === 0 && bishops > 0 && !(bishopSquareColors[0] && bishopSquareColors[1])) {
    return true;
  }
  return false;
}

export function getGameStatus(pos: Position, repetitionKeys?: string[], knownLegal?: Move[]): GameStatus {
  const legal = knownLegal ?? generateLegalMoves(pos);
  const inCheck = isInCheck(pos, pos.turn);

  if (legal.length === 0) {
    if (inCheck) {
      return { over: true, inCheck: true, winner: opposite(pos.turn), reason: 'checkmate' };
    }
    return { over: true, inCheck: false, winner: null, reason: 'stalemate' };
  }

  if (pos.halfmove >= 100) {
    return { over: true, inCheck, winner: null, reason: 'fifty-move' };
  }

  if (insufficientMaterial(pos.board)) {
    return { over: true, inCheck, winner: null, reason: 'insufficient-material' };
  }

  if (repetitionKeys && repetitionKeys.length > 0) {
    const key = positionKey(pos);
    let count = 0;
    for (let i = 0; i < repetitionKeys.length; i++) {
      if (repetitionKeys[i] === key) count++;
    }
    if (count >= 3) {
      return { over: true, inCheck, winner: null, reason: 'threefold' };
    }
  }

  return { over: false, inCheck, winner: null, reason: 'playing' };
}

/** Converts a legal move into Standard Algebraic Notation (SAN). */
export function moveToSan(pos: Position, move: Move, knownLegal?: Move[]): string {
  const legal = knownLegal ?? generateLegalMoves(pos);
  const piece = pos.board[move.from] || move.piece;
  const type = piece.toLowerCase();
  let san: string;

  if (move.castle === 'k') {
    san = 'O-O';
  } else if (move.castle === 'q') {
    san = 'O-O-O';
  } else if (type === 'p') {
    const capture = move.captured ? `${'abcdefgh'.charAt(move.from & 7)}x` : '';
    san = `${capture}${squareName(move.to)}${move.promotion ? `=${move.promotion.toUpperCase()}` : ''}`;
  } else {
    let disambiguation = '';
    const hasAmbiguity = legal.some(
      (m) => m.to === move.to && m.from !== move.from && pos.board[m.from].toLowerCase() === type,
    );
    if (hasAmbiguity) {
      const sameFile = legal.some(
        (m) =>
          m.to === move.to &&
          m.from !== move.from &&
          pos.board[m.from].toLowerCase() === type &&
          (m.from & 7) === (move.from & 7),
      );
      const sameRank = legal.some(
        (m) =>
          m.to === move.to &&
          m.from !== move.from &&
          pos.board[m.from].toLowerCase() === type &&
          (m.from >> 3) === (move.from >> 3),
      );
      if (!sameFile) {
        disambiguation = 'abcdefgh'.charAt(move.from & 7);
      } else if (!sameRank) {
        disambiguation = String(8 - (move.from >> 3));
      } else {
        disambiguation = squareName(move.from);
      }
    }
    san = `${type.toUpperCase()}${disambiguation}${move.captured ? 'x' : ''}${squareName(move.to)}`;
  }

  const next = makeMove(pos, move);
  if (isInCheck(next, next.turn)) {
    const replies = generateLegalMoves(next);
    san += replies.length === 0 ? '#' : '+';
  }
  return san;
}

/** Counts leaf nodes for engine verification (perft). */
export function perft(pos: Position, depth: number): number {
  if (depth <= 0) return 1;
  const moves = generateLegalMoves(pos);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (let i = 0; i < moves.length; i++) {
    nodes += perft(makeMove(pos, moves[i]), depth - 1);
  }
  return nodes;
}
