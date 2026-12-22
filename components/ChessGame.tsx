'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import {
  findKing,
  generateLegalMoves,
  getGameStatus,
  initialPosition,
  makeMove,
  moveToSan,
  pieceColor,
  positionKey,
  squareName,
} from '@/lib/chess';
import type { Color, Move, Position } from '@/lib/chess';
import { chooseAiMove } from '@/lib/chessAi';
import type { Difficulty } from '@/lib/chessAi';

const START = initialPosition();
const START_KEY = positionKey(START);

const GLYPHS: Record<string, string> = {
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

const PIECE_NAMES: Record<string, string> = {
  k: '킹',
  q: '퀸',
  r: '룩',
  b: '비숍',
  n: '나이트',
  p: '폰',
};

const CAPTURE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: '쉬움',
  medium: '보통',
  hard: '어려움',
};

const FILE_LETTERS = 'abcdefgh';

interface HistoryItem {
  move: Move;
  san: string;
  before: Position;
  after: Position;
}

interface PromotionState {
  from: number;
  to: number;
  color: Color;
}

function sideLabel(color: Color): string {
  return color === 'w' ? '백' : '흑';
}

function sortCaptured(pieces: string[]): string[] {
  return pieces
    .slice()
    .sort((a, b) => CAPTURE_VALUES[b.toLowerCase()] - CAPTURE_VALUES[a.toLowerCase()]);
}

export default function ChessGame() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [mode, setMode] = useState<'ai' | 'human'>('ai');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [selected, setSelected] = useState<number | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PromotionState | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const position: Position = history.length > 0 ? history[history.length - 1].after : START;

  const repetitionKeys = useMemo(
    () => [START_KEY, ...history.map((item) => positionKey(item.after))],
    [history],
  );
  const legalMoves = useMemo(() => generateLegalMoves(position), [position]);
  const status = useMemo(
    () => getGameStatus(position, repetitionKeys, legalMoves),
    [position, repetitionKeys, legalMoves],
  );

  const aiColor: Color = playerColor === 'w' ? 'b' : 'w';
  const isAiTurn = mode === 'ai' && position.turn === aiColor && !status.over;
  const canInteract = !status.over && !pendingPromotion && !isAiTurn;
  const lastMove = history.length > 0 ? history[history.length - 1].move : null;
  const boardFlipped = (mode === 'ai' && playerColor === 'b') !== flipped;

  const legalTargets = useMemo(() => {
    const targets = new Set<number>();
    if (selected !== null) {
      for (const move of legalMoves) {
        if (move.from === selected) targets.add(move.to);
      }
    }
    return targets;
  }, [legalMoves, selected]);

  const movablePieces = useMemo(() => {
    const squares = new Set<number>();
    if (!canInteract) return squares;
    if (mode === 'ai' && position.turn !== playerColor) return squares;
    for (const move of legalMoves) squares.add(move.from);
    return squares;
  }, [canInteract, legalMoves, mode, playerColor, position.turn]);

  const checkSquare = status.inCheck ? findKing(position.board, position.turn) : -1;

  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];
  for (const item of history) {
    const captured = item.move.captured;
    if (!captured) continue;
    if (pieceColor(captured) === 'b') capturedByWhite.push(captured);
    else capturedByBlack.push(captured);
  }
  const whiteCapturedScore = capturedByWhite.reduce(
    (sum, piece) => sum + CAPTURE_VALUES[piece.toLowerCase()],
    0,
  );
  const blackCapturedScore = capturedByBlack.reduce(
    (sum, piece) => sum + CAPTURE_VALUES[piece.toLowerCase()],
    0,
  );
  const materialEdge = whiteCapturedScore - blackCapturedScore;

  const movePairs = useMemo(() => {
    const pairs: Array<{ no: number; white?: HistoryItem; black?: HistoryItem }> = [];
    for (let i = 0; i < history.length; i += 2) {
      pairs.push({ no: i / 2 + 1, white: history[i], black: history[i + 1] });
    }
    return pairs;
  }, [history]);

  const commitMove = useCallback((move: Move) => {
    setHistory((prev) => {
      const current = prev.length > 0 ? prev[prev.length - 1].after : START;
      const san = moveToSan(current, move);
      const after = makeMove(current, move);
      return [...prev, { move, san, before: current, after }];
    });
    setSelected(null);
    setPendingPromotion(null);
  }, []);

  // AI turn effect
  useEffect(() => {
    if (mode !== 'ai' || status.over || position.turn !== aiColor) {
      setAiThinking(false);
      return;
    }

    let cancelled = false;
    setSelected(null);
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      let move: Move | null = null;
      try {
        move = chooseAiMove(position, difficulty);
      } catch (error) {
        console.error('AI move failed', error);
      }
      if (cancelled) return;
      setAiThinking(false);
      if (move) commitMove(move);
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [position, mode, aiColor, difficulty, status.over, commitMove]);

  // Keep the newest move visible in the score sheet.
  useEffect(() => {
    const el = moveListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length]);

  function handleSquare(sq: number) {
    if (!canInteract) return;
    if (mode === 'ai' && position.turn !== playerColor) return;

    const piece = position.board[sq];

    if (selected !== null) {
      const candidates = legalMoves.filter((move) => move.from === selected && move.to === sq);
      if (candidates.length > 0) {
        if (candidates.length > 1 && candidates[0].promotion) {
          setPendingPromotion({ from: selected, to: sq, color: position.turn });
          return;
        }
        commitMove(candidates[0]);
        return;
      }
    }

    if (piece && pieceColor(piece) === position.turn) {
      setSelected(selected === sq ? null : sq);
    } else {
      setSelected(null);
    }
  }

  function choosePromotion(type: 'q' | 'r' | 'b' | 'n') {
    if (!pendingPromotion) return;
    const move = legalMoves.find(
      (m) =>
        m.from === pendingPromotion.from &&
        m.to === pendingPromotion.to &&
        m.promotion === type,
    );
    if (move) commitMove(move);
    else setPendingPromotion(null);
  }

  function handleDragStart(sq: number, event: ReactDragEvent<HTMLSpanElement>) {
    if (!canInteract || !movablePieces.has(sq)) {
      event.preventDefault();
      return;
    }
    setSelected(sq);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(sq));
  }

  function handleDragOver(sq: number, event: ReactDragEvent<HTMLButtonElement>) {
    if (!canInteract) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  function handleDrop(sq: number, event: ReactDragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!canInteract) return;
    handleSquare(sq);
  }

  const newGame = useCallback(() => {
    setHistory([]);
    setSelected(null);
    setPendingPromotion(null);
    setFlipped(false);
    setAiThinking(false);
  }, []);

  function undo() {
    setSelected(null);
    setPendingPromotion(null);
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      let next = prev.slice(0, -1);
      if (mode === 'ai') {
        // Keep removing moves until it is the human player's turn again.
        while (next.length > 0 && next[next.length - 1].after.turn !== playerColor) {
          next = next.slice(0, -1);
        }
      }
      return next;
    });
  }

  function changeMode(nextMode: 'ai' | 'human') {
    if (nextMode === mode) return;
    setMode(nextMode);
    newGame();
  }

  function changePlayerColor(nextColor: Color) {
    if (nextColor === playerColor) return;
    setPlayerColor(nextColor);
    newGame();
  }

  let headline: string;
  let detail: string;
  if (status.reason === 'checkmate' && status.winner) {
    headline = `${sideLabel(status.winner)} 승리!`;
    detail = '체크메이트 – 상대 왕이 막을 수 없는 체크에 걸렸습니다.';
  } else if (status.reason === 'stalemate') {
    headline = '무승부';
    detail = '스테일메이트 – 둘 수 있는 수가 없지만 체크는 아닙니다.';
  } else if (status.reason === 'fifty-move') {
    headline = '무승부';
    detail = '50수 규칙 – 50수 동안 폰 이동과 캡처가 없었습니다.';
  } else if (status.reason === 'threefold') {
    headline = '무승부';
    detail = '동일한 국면이 세 번 반복되었습니다.';
  } else if (status.reason === 'insufficient-material') {
    headline = '무승부';
    detail = '기물 부족 – 승리를 만들 기물이 남아 있지 않습니다.';
  } else if (isAiTurn) {
    headline = aiThinking ? 'AI가 생각 중...' : 'AI 차례';
    detail = `${sideLabel(position.turn)} 차례 · 난이도 ${DIFFICULTY_LABEL[difficulty]}`;
  } else {
    headline = `${sideLabel(position.turn)}의 차례`;
    if (status.inCheck) {
      detail = '체크! 왕을 지켜야 합니다.';
    } else if (mode === 'ai') {
      detail = '당신의 차례입니다. 말을 선택해 이동하세요.';
    } else {
      detail = `${sideLabel(position.turn)} 플레이어가 말을 이동하세요.`;
    }
  }

  const whiteLabel = mode === 'ai' ? (playerColor === 'w' ? '백 · 나' : '백 · AI') : '백';
  const blackLabel = mode === 'ai' ? (playerColor === 'b' ? '흑 · 나' : '흑 · AI') : '흑';

  const order: number[] = [];
  for (let i = 0; i < 64; i++) order.push(boardFlipped ? 63 - i : i);
  const lastIndex = history.length - 1;

  return (
    <main className="chess-shell">
      <div className="chess-container">
        <header className="chess-header">
          <div className="chess-brand">
            <span className="brand-mark" aria-hidden="true">
              ♞
            </span>
            <div>
              <p className="chess-eyebrow">CHESS ARENA</p>
              <h1 className="chess-title">체스 아레나</h1>
            </div>
          </div>
          <p className="chess-tagline">AI 대전 · 2인 대전 · 완전한 체스 규칙</p>
        </header>

        <div className="chess-layout">
          <section className="board-column" aria-label="체스 보드">
            <div className="board-frame">
              <div className="chess-board" role="grid" aria-label="체스판">
                {order.map((sq, displayIndex) => {
                  const piece = position.board[sq];
                  const color = pieceColor(piece);
                  const row = Math.floor(displayIndex / 8);
                  const col = displayIndex % 8;
                  const isLight = ((sq >> 3) + (sq & 7)) % 2 === 0;
                  const isSelected = selected === sq;
                  const isLast = lastMove !== null && (lastMove.from === sq || lastMove.to === sq);
                  const isCheck = checkSquare === sq;
                  const isTarget = legalTargets.has(sq);
                  const isCaptureTarget = isTarget && Boolean(piece);
                  const isMovable = movablePieces.has(sq);
                  const isPromotionSquare =
                    pendingPromotion !== null &&
                    (pendingPromotion.from === sq || pendingPromotion.to === sq);

                  const classes = ['sq', isLight ? 'sq-light' : 'sq-dark'];
                  if (isLast) classes.push('sq-last');
                  if (isSelected || isPromotionSquare) classes.push('sq-selected');
                  if (isCheck) classes.push('sq-check');
                  if (isMovable) classes.push('sq-movable');
                  if (isTarget) classes.push(isCaptureTarget ? 'sq-capture' : 'sq-target');

                  const squareLabel = squareName(sq);
                  const pieceLabel = piece
                    ? `${color === 'w' ? '백' : '흑'} ${PIECE_NAMES[piece.toLowerCase()]}`
                    : '빈 칸';
                  const canDrag = canInteract && isMovable;

                  return (
                    <button
                      key={sq}
                      type="button"
                      className={classes.join(' ')}
                      data-square={squareLabel}
                      aria-label={`${squareLabel} ${pieceLabel}`}
                      aria-pressed={isSelected}
                      onClick={() => handleSquare(sq)}
                      onDragOver={(event) => handleDragOver(sq, event)}
                      onDrop={(event) => handleDrop(sq, event)}
                    >
                      {col === 0 && (
                        <span className="coord coord-rank" aria-hidden="true">
                          {8 - (sq >> 3)}
                        </span>
                      )}
                      {row === 7 && (
                        <span className="coord coord-file" aria-hidden="true">
                          {FILE_LETTERS.charAt(sq & 7)}
                        </span>
                      )}
                      {piece && (
                        <span
                          className={`piece ${color === 'w' ? 'piece-white' : 'piece-black'}`}
                          draggable={canDrag}
                          onDragStart={(event) => handleDragStart(sq, event)}
                          aria-hidden="true"
                        >
                          {GLYPHS[piece.toLowerCase()]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {pendingPromotion && (
                <div className="promotion-overlay" role="dialog" aria-label="프로모션 선택">
                  <div className="promotion-card">
                    <p className="promotion-title">승격할 기물을 선택하세요</p>
                    <div className="promotion-options">
                      {(['q', 'r', 'b', 'n'] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          className="promotion-btn"
                          aria-label={`${PIECE_NAMES[type]}로 승격`}
                          onClick={() => choosePromotion(type)}
                        >
                          <span
                            className={`promotion-piece ${
                              pendingPromotion.color === 'w' ? 'piece-white' : 'piece-black'
                            }`}
                            aria-hidden="true"
                          >
                            {GLYPHS[type]}
                          </span>
                          <span className="promotion-name">{PIECE_NAMES[type]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="board-underbar">
              <span>{mode === 'ai' ? `나: ${sideLabel(playerColor)} · AI: ${sideLabel(aiColor)}` : '2인 대전'}</span>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                data-action="flip"
                onClick={() => setFlipped((value) => !value)}
              >
                보드 돌리기
              </button>
            </div>
          </section>

          <aside className="side-panel">
            <section
              className={`panel-card status-card${status.over ? ' status-over' : ''}`}
              aria-live="polite"
            >
              <div className="status-head">
                <span
                  className={`turn-dot ${
                    status.over ? 'turn-over' : position.turn === 'w' ? 'turn-white' : 'turn-black'
                  }`}
                  aria-hidden="true"
                >
                  {status.over ? '✦' : position.turn === 'w' ? '♔' : '♚'}
                </span>
                <div className="status-copy">
                  <h2 className="status-title">{headline}</h2>
                  <p className="status-detail">{detail}</p>
                </div>
                {aiThinking && (
                  <span className="thinking-dots" aria-label="AI가 생각하는 중">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
              <div className="status-badges">
                <span className="badge">수 {history.length}</span>
                <span className="badge">난이도 {DIFFICULTY_LABEL[difficulty]}</span>
                {status.inCheck && !status.over && <span className="badge badge-check">체크!</span>}
                {status.over && <span className="badge badge-result">대국 종료</span>}
              </div>
            </section>

            <div className="controls-row">
              <button
                type="button"
                className="btn btn-primary"
                data-action="new-game"
                onClick={newGame}
              >
                새 게임
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                data-action="undo"
                onClick={undo}
                disabled={history.length === 0}
              >
                되돌리기
              </button>
            </div>

            <section className="panel-card settings-card">
              <div className="setting-row">
                <span className="setting-label">상대</span>
                <div className="segmented" role="group" aria-label="상대 선택">
                  <button
                    type="button"
                    className={`segment${mode === 'ai' ? ' segment-active' : ''}`}
                    data-opponent="ai"
                    aria-pressed={mode === 'ai'}
                    onClick={() => changeMode('ai')}
                  >
                    AI 대전
                  </button>
                  <button
                    type="button"
                    className={`segment${mode === 'human' ? ' segment-active' : ''}`}
                    data-opponent="human"
                    aria-pressed={mode === 'human'}
                    onClick={() => changeMode('human')}
                  >
                    2인 대전
                  </button>
                </div>
              </div>

              {mode === 'ai' && (
                <div className="setting-row">
                  <span className="setting-label">난이도</span>
                  <div className="segmented" role="group" aria-label="난이도 선택">
                    {(['easy', 'medium', 'hard'] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        className={`segment${difficulty === level ? ' segment-active' : ''}`}
                        data-difficulty={level}
                        aria-pressed={difficulty === level}
                        onClick={() => setDifficulty(level)}
                      >
                        {DIFFICULTY_LABEL[level]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === 'ai' && (
                <div className="setting-row">
                  <span className="setting-label">내 색상</span>
                  <div className="segmented" role="group" aria-label="내 색상 선택">
                    <button
                      type="button"
                      className={`segment${playerColor === 'w' ? ' segment-active' : ''}`}
                      data-side="w"
                      aria-pressed={playerColor === 'w'}
                      onClick={() => changePlayerColor('w')}
                    >
                      백 (선공)
                    </button>
                    <button
                      type="button"
                      className={`segment${playerColor === 'b' ? ' segment-active' : ''}`}
                      data-side="b"
                      aria-pressed={playerColor === 'b'}
                      onClick={() => changePlayerColor('b')}
                    >
                      흑 (후공)
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="panel-card captured-card">
              <div className="player-capture-row">
                <span className="capture-side">{whiteLabel}</span>
                <span className="captured-pieces">
                  {sortCaptured(capturedByWhite).map((piece, index) => (
                    <span key={`${piece}-${index}`} className="captured-glyph piece-black">
                      {GLYPHS[piece.toLowerCase()]}
                    </span>
                  ))}
                  {capturedByWhite.length === 0 && <span className="captured-empty">잡은 기물 없음</span>}
                </span>
                {materialEdge > 0 && <span className="advantage">+{materialEdge}</span>}
              </div>
              <div className="player-capture-row">
                <span className="capture-side">{blackLabel}</span>
                <span className="captured-pieces">
                  {sortCaptured(capturedByBlack).map((piece, index) => (
                    <span key={`${piece}-${index}`} className="captured-glyph piece-white">
                      {GLYPHS[piece.toLowerCase()]}
                    </span>
                  ))}
                  {capturedByBlack.length === 0 && <span className="captured-empty">잡은 기물 없음</span>}
                </span>
                {materialEdge < 0 && <span className="advantage">+{-materialEdge}</span>}
              </div>
            </section>

            <section className="panel-card moves-card">
              <h2 className="card-title">기보</h2>
              <div className="moves-scroll" ref={moveListRef}>
                {movePairs.length === 0 ? (
                  <p className="moves-empty">
                    아직 기보가 없습니다.
                    <br />
                    말을 클릭해 첫 수를 두세요.
                  </p>
                ) : (
                  <div className="moves-grid">
                    {movePairs.map((pair, pairIndex) => {
                      const whiteIndex = pairIndex * 2;
                      const blackIndex = pairIndex * 2 + 1;
                      return (
                        <div className="move-row" key={pair.no}>
                          <span className="move-no">{pair.no}.</span>
                          <span
                            className={`move-san${
                              whiteIndex === lastIndex ? ' move-current' : ''
                            }`}
                          >
                            {pair.white ? pair.white.san : ''}
                          </span>
                          <span
                            className={`move-san${
                              blackIndex === lastIndex ? ' move-current' : ''
                            }`}
                          >
                            {pair.black ? pair.black.san : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <p className="panel-tip">
              말을 클릭하거나 드래그해 이동하세요. 합법적인 칸은 점으로 표시됩니다.
            </p>
          </aside>
        </div>
      </div>
    </main>
  );
}
