/**
 * Engine verification: standard perft positions, SAN output, draw/check
 * detection and AI sanity checks. Run with: tsx scripts/chess-perft.ts
 */
import assert from 'node:assert/strict';
import {
  fromFen,
  generateLegalMoves,
  getGameStatus,
  initialPosition,
  makeMove,
  moveToSan,
  perft,
  positionKey,
  uci,
} from '../lib/chess';
import { chooseAiMove } from '../lib/chessAi';

interface PerftCase {
  name: string;
  fen: string;
  expected: number[];
}

const cases: PerftCase[] = [
  {
    name: 'initial position',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    expected: [20, 400, 8902, 197281],
  },
  {
    name: 'kiwipete',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    expected: [48, 2039, 97862],
  },
  {
    name: 'endgame position 3',
    fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    expected: [14, 191, 2812, 43238],
  },
  {
    name: 'position 4',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    expected: [6, 264, 9467],
  },
  {
    name: 'position 5',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    expected: [44, 1486, 62379],
  },
  {
    name: 'position 6',
    fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    expected: [46, 2079, 89890],
  },
];

let totalNodes = 0;
for (const testCase of cases) {
  const pos = fromFen(testCase.fen);
  for (let depth = 1; depth <= testCase.expected.length; depth++) {
    const started = Date.now();
    const nodes = perft(pos, depth);
    totalNodes += nodes;
    const expected = testCase.expected[depth - 1];
    assert.equal(nodes, expected, `${testCase.name} perft(${depth})`);
    console.log(`perft ${testCase.name} depth ${depth}: ${nodes} (${Date.now() - started}ms)`);
  }
}

// SAN generation
{
  const start = initialPosition();
  const e4 = generateLegalMoves(start).find((m) => uci(m) === 'e2e4')!;
  assert.equal(moveToSan(start, e4), 'e4');
  const afterE4 = makeMove(start, e4);
  const c5 = generateLegalMoves(afterE4).find((m) => uci(m) === 'c7c5')!;
  assert.equal(moveToSan(afterE4, c5), 'c5');
  const afterC5 = makeMove(afterE4, c5);
  const nf3 = generateLegalMoves(afterC5).find((m) => uci(m) === 'g1f3')!;
  assert.equal(moveToSan(afterC5, nf3), 'Nf3');
}

// Castling SAN + king/rook placement
{
  const pos = fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const castle = generateLegalMoves(pos).find((m) => m.castle === 'k')!;
  assert.equal(moveToSan(pos, castle), 'O-O');
  const next = makeMove(pos, castle);
  assert.equal(next.board[62], 'K');
  assert.equal(next.board[61], 'R');
  assert.equal(next.board[60], '');
  assert.equal(next.board[63], '');
  assert.equal(next.castling, 'kq');
}

// En passant
{
  const pos = fromFen('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
  const ep = generateLegalMoves(pos).find((m) => m.enPassant)!;
  assert.equal(uci(ep), 'e5d6');
  assert.equal(moveToSan(pos, ep), 'exd6');
  const next = makeMove(pos, ep);
  assert.equal(next.board[27], '');
  assert.equal(next.board[19], 'P');
}

// Promotion (four options + SAN)
{
  const pos = fromFen('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  const promos = generateLegalMoves(pos).filter((m) => m.promotion);
  assert.equal(promos.length, 4);
  const q = promos.find((m) => m.promotion === 'q')!;
  assert.equal(moveToSan(pos, q), 'e8=Q');
  assert.equal(makeMove(pos, q).board[4], 'Q');
}

// Disambiguation SAN: both rooks can reach d1, so the a-file rook must be named.
{
  const pos = fromFen('4k3/8/8/8/8/8/4K3/R6R w - - 0 1');
  const move = generateLegalMoves(pos).find((m) => uci(m) === 'a1d1')!;
  assert.equal(moveToSan(pos, move), 'Rad1');
}

// Checkmate and stalemate detection
{
  const mate = fromFen('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  const move = generateLegalMoves(mate).find((m) => uci(m) === 'a1a8')!;
  assert.equal(moveToSan(mate, move), 'Ra8#');
  const after = makeMove(mate, move);
  const status = getGameStatus(after);
  assert.equal(status.over, true);
  assert.equal(status.reason, 'checkmate');
  assert.equal(status.winner, 'w');

  const stalemate = fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const staleStatus = getGameStatus(stalemate);
  assert.equal(staleStatus.over, true);
  assert.equal(staleStatus.reason, 'stalemate');
  assert.equal(staleStatus.winner, null);

  const insufficient = getGameStatus(fromFen('8/8/4k3/8/8/2K1B3/8/8 w - - 0 1'));
  assert.equal(insufficient.reason, 'insufficient-material');
}

// Threefold repetition
{
  const start = initialPosition();
  const keys = [positionKey(start)];
  let pos = start;
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (let round = 0; round < 2; round++) {
    for (const target of cycle) {
      const move = generateLegalMoves(pos).find((m) => uci(m) === target)!;
      pos = makeMove(pos, move);
      keys.push(positionKey(pos));
    }
  }
  const status = getGameStatus(pos, keys);
  assert.equal(status.reason, 'threefold');
  assert.equal(status.over, true);
}

// AI sanity: returns legal moves and finds mate in one
{
  const mate = fromFen('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const move = chooseAiMove(mate, difficulty);
    assert.ok(move, `AI should return a move (${difficulty})`);
    const legal = generateLegalMoves(mate).some(
      (m) => m.from === move.from && m.to === move.to && m.promotion === move.promotion,
    );
    assert.ok(legal, `AI move should be legal (${difficulty})`);
  }
  const hardMove = chooseAiMove(mate, 'hard')!;
  assert.equal(uci(hardMove), 'a1a8', 'hard AI should find mate in one');

  const start = initialPosition();
  const started = Date.now();
  const opening = chooseAiMove(start, 'hard')!;
  const elapsed = Date.now() - started;
  assert.ok(generateLegalMoves(start).some((m) => uci(m) === uci(opening)));
  console.log(`hard AI opening: ${uci(opening)} in ${elapsed}ms`);

  const midgame = fromFen('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 4');
  const startedMid = Date.now();
  const best = chooseAiMove(midgame, 'hard')!;
  const elapsedMid = Date.now() - startedMid;
  assert.ok(generateLegalMoves(midgame).some((m) => uci(m) === uci(best)));
  console.log(`hard AI midgame: ${uci(best)} in ${elapsedMid}ms`);
}

console.log(`\nAll chess engine checks passed (${totalNodes} perft nodes).`);
