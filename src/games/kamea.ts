import type { GameDef, GameResult, Side } from '../engine/types';
import { markedMove, otherSide, personaBlock, pickRandom, TABLE_TALK } from './common';

export const tiles = ['bryyrbb', 'ryyrbyb', 'yyrbrbr', 'yrbpbry', 'rbrbryy', 'bybryyr', 'bbryyrb'].join('');
const initial = 'BBBBBBB' + '.'.repeat(35) + 'WWWWWWW';
const names = ['White', 'Black'];
const pieces = 'WB';
const straight = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const diagonal = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
const leap = [[1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]];
const directions: Record<string, number[][]> = { r: straight, b: diagonal, y: leap, p: [...straight, ...diagonal] };
export const square = (i: number) => 'abcdefg'[i % 7] + (7 - Math.floor(i / 7));
type Move = { from: number; to: number; label: string };

export interface KameaState {
  board: string;
  turn: Side;
  ply: number;
  last: Move | null;
  counts: Record<string, number>;
  result: GameResult | null;
}

const count = (board: string, side: Side) => board.split(pieces[side]).length - 1;
export const lastStand = (board: string, side: Side) =>
  count(board, side) === 2 && count(board, otherSide(side)) > 2;

function formation(board: string, side: Side) {
  const colors = new Set<string>();
  const rank = side === 0 ? 0 : 42;
  for (let i = rank; i < rank + 7; i++) if (board[i] === pieces[side]) colors.add(tiles[i]);
  return colors.size >= 2;
}

function moves(board: string, side: Side): Move[] {
  const prism = lastStand(board, side);
  const options: Move[] = [];
  for (let from = 0; from < 49; from++) {
    if (board[from] !== pieces[side]) continue;
    const tile = prism ? 'p' : tiles[from];
    for (const [dr, dc] of directions[tile]) {
      for (let d = 1; d <= (tile === 'y' ? 1 : 3); d++) {
        const row = Math.floor(from / 7) + dr * d;
        const col = (from % 7) + dc * d;
        if (row < 0 || row >= 7 || col < 0 || col >= 7) break;
        const to = 7 * row + col;
        if (board[to] === pieces[side]) break;
        options.push({ from, to, label: square(from) + '-' + square(to) });
        if (board[to] !== '.') break;
      }
    }
  }
  return options;
}

export const legalMoves = (s: KameaState) => s.result ? [] : moves(s.board, s.turn);

function movePiece(board: string, { from, to }: Move) {
  const next = [...board];
  next[to] = next[from];
  next[from] = '.';
  return next.join('');
}

function outcome(board: string, turn: Side, occurrences: number, ply: number): GameResult | null {
  const mover = otherSide(turn);
  const win = (winner: Side, why: string) => ({ winner, summary: names[winner] + ' wins by ' + why + '.' });
  if (count(board, turn) <= 1) return win(mover, 'capture');
  if (formation(board, turn)) return win(turn, 'holding two colors on the far rank');
  const replies = moves(board, turn);
  if (!replies.length) return win(mover, 'leaving no legal reply');
  if (occurrences >= 3) return { winner: null, summary: 'Draw by threefold repetition.' };
  // Only a capture can break a hold.
  if (formation(board, mover) && replies.every(m => board[m.to] === '.' || formation(movePiece(board, m), mover))) {
    return win(mover, 'an unbreakable hold');
  }
  return ply >= 120 ? { winner: null, summary: 'Draw after 120 plies.' } : null;
}

function advance(state: KameaState, last: Move): KameaState {
  const board = movePiece(state.board, last);
  const turn = otherSide(state.turn);
  const ply = state.ply + 1;
  const key = turn + board;
  const counts = { ...state.counts, [key]: (state.counts[key] ?? 0) + 1 };
  return { board, turn, ply, last, counts, result: outcome(board, turn, counts[key], ply) };
}

function render(board: string) {
  const cells = [...board].map((piece, i) => piece + tiles[i]);
  const rows = Array.from({ length: 7 }, (_, r) => (7 - r) + ' ' + cells.slice(r * 7, r * 7 + 7).join(' '));
  return ['  a  b  c  d  e  f  g', ...rows].join('\n');
}

export const kameaGame: GameDef<KameaState, { showLegalMoves: boolean }> = {
  id: 'kamea', name: 'Kamea', kind: 'board', tagline: 'Every tile changes the fight.',
  sideLabels: () => ['White', 'Black'],
  defaultSetup: { showLegalMoves: true },
  create: () => ({ board: initial, turn: 0, ply: 0, last: null, counts: { ['0' + initial]: 1 }, result: null }),
  currentSide: s => s.turn,
  buildMessages(state, { setup, side, me, opponent, feedback }) {
    const system = 'You are ' + names[side] + ' against ' + opponent.name + '. ' +
      'White (W) moves first from rank 1, Black (B) from rank 7. Each cell shows W, B or . (empty), then the tile. ' +
      'Use the starting tile. Slide 1–3 spaces without jumping, r orthogonal, b diagonal, p either. ' +
      'Tile y jumps like a chess knight. Land on an empty square or capture an enemy by replacement. ' +
      'Last Stand gives both pieces prism movement at two pieces against three or more. ' +
      'Hold two different printed colors on the enemy starting rank through a reply to win. An unbreakable hold wins immediately. ' +
      'Also win by leaving the enemy one piece or no moves. Draw by threefold repetition or 120 plies.\n' +
      TABLE_TALK + '\nMOVE: <source-destination, e.g. a1-d4>' + personaBlock(me);
    const lines = [render(state.board), 'Ply ' + state.ply + '. ' + status(state)];
    if (setup.showLegalMoves) lines.push('Legal moves: ' + legalMoves(state).map(m => m.label).join(' '));
    if (feedback) lines.push('Rejected: ' + feedback);
    return [{ role: 'system', content: system }, { role: 'user', content: lines.join('\n') }];
  },
  apply(state, side, answer) {
    if (side !== state.turn) return { ok: false, reason: 'Wrong side to move' };
    const label = (markedMove(answer) ?? answer.trim()).toLowerCase();
    const move = legalMoves(state).find(m => m.label === label);
    if (!move) return { ok: false, reason: 'Choose a legal move in the form MOVE: a1-d4' };
    return { ok: true, state: advance(state, move), label };
  },
  fallbackMove(state) {
    const move = pickRandom(legalMoves(state));
    return move ? { state: advance(state, move), label: move.label } : null;
  },
  result: s => s.result,
  status,
};

function status(s: KameaState) {
  const stand = lastStand(s.board, 0) ? ' · White Last Stand' : lastStand(s.board, 1) ? ' · Black Last Stand' : '';
  return names[s.turn] + ' to move' + stand;
}
