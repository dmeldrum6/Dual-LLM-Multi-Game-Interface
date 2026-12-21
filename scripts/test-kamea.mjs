import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
try {
  const { kameaGame: game, legalMoves } = await vite.ssrLoadModule('/src/games/kamea.ts');
  const start = game.create(game.defaultSetup);
  assert.equal(legalMoves(start).length, 24);
  assert.equal(game.apply(start, 0, 'MOVE: a1-a7').ok, false);
  assert.equal(game.apply(start, 1, 'MOVE: a7-d4').ok, false);
  const me = { name: 'A', persona: '' };
  const messages = game.buildMessages(start, { setup: game.defaultSetup, me, opponent: me, side: 0, feedback: null });
  assert.match(messages[1].content, /a1-d4/);
  for (const [moves, winner] of [
    ['f1-f3 e7-e4 b1-e4 g7-e5 e4-b7 a7-d4 g1-d4 e5-e2 d4-d7', 0],
    ['c1-c4 f7-c4 g1-e3 c4-f1 e1-d3 f1-d1 d3-e2 d1-e3 a1-d4 g7-d4 e2-e3 d4-e3', 1],
    ['f1-f4 b7-b4 f4-f1 b4-b7 '.repeat(2).trim(), null],
  ]) {
    let state = start;
    for (const move of moves.split(' ')) {
      const result = game.apply(state, state.turn, 'Ready.\nMOVE: ' + move);
      assert.equal(result.ok, true, move);
      state = result.state;
    }
    assert.equal(game.result(state).winner, winner);
    assert.equal(game.fallbackMove(state), null);
    assert.deepEqual(start, game.create(game.defaultSetup));
  }
  console.log('Kamea prompts, moves, wins and repetition passed.');
} finally {
  await vite.close();
}
