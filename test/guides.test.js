import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/games/registry.js';
import { DIFFICULTIES, generatePuzzle } from '../src/engine/generate.js';
import { Session } from '../src/engine/session.js';

const matrix = !!process.env.GUIDE_MATRIX;
for (const game of GAMES) {
  const { default: rules, solutionCount } = await import(`../src/games/${game.id}/index.js`);
  const guide = (await import(`../src/games/${game.id}/guide.js`)).default;
  test(`${game.name}：从当前盘面逐步推理，不依赖预存解题顺序，可撤销且能走到终局`, () => {
    const sizes = matrix ? game.sizes : [game.defaultSize];
    const levels = matrix ? DIFFICULTIES : ['easy', 'hard'];
    const cases = sizes.flatMap(([width, height]) => levels.map((difficulty) => ({ width, height, difficulty, seed: matrix ? 1 : 27 })));
    for (const params of cases) {
      const p = generatePuzzle(rules, params);
      if (matrix) {
        const { count, aborted } = solutionCount(p, { limit: 2, nodeLimit: 200000 });
        assert.equal(aborted, false, JSON.stringify(params));
        assert.equal(count, 1, JSON.stringify(params));
      }
      delete p.order;
      const s = new Session(rules, p);
      while (!s.solved) {
        const before = JSON.stringify(s.state);
        const h = guide(p, s.state);
        assert.equal(JSON.stringify(s.state), before, '预览不落笔');
        assert.ok(h?.focus && h.reason && h.message && h.target.label && h.rule);
        assert.doesNotMatch(h.reason + h.focus + h.message, /undefined|NaN/);
        assert.notEqual(h.rule, 'correction');
        assert.ok(Number.isFinite(h.target.x) && Number.isFinite(h.target.y));
        assert.ok(s.apply(h.state));
        assert.deepEqual(s.findWrong(), []);
        assert.ok(s.moves < 2000);
        if (s.moves === 1) {
          assert.ok(s.undo());
          assert.equal(JSON.stringify(s.state), before);
          assert.ok(s.redo());
        }
      }
    }
  });
}

test('数独：有错误时只撤掉一格，不泄露正确数字，不顺带改动其他格', async () => {
  const { default: rules } = await import('../src/games/sudoku/index.js');
  const { default: guide } = await import('../src/games/sudoku/guide.js');
  const p = rules.generate({ width: 9, height: 9, difficulty: 'medium', seed: 123456 });
  const s = rules.initialState(p);
  for (const i of p.order.slice(0, 2)) s.v[i] = p.solution[i] % 9 + 1;
  const step = guide(p, s);
  assert.equal(step.rule, 'correction');
  assert.equal(rules.findWrong(p, step.state).length, 1);
  assert.equal(rules.findWrong(p, s).length, 2);
  assert.equal(step.state.v.filter(Boolean).length, 1);
});

test('数回：误标 × 时提示先检查该叉号，不在错误前提上推理', async () => {
  const { default: rules } = await import('../src/games/slitherlink/index.js');
  const { default: guide } = await import('../src/games/slitherlink/guide.js');
  const p = rules.generate({ width: 5, height: 5, difficulty: 'easy', seed: 5 });
  const s = rules.initialState(p);
  const i = p.solution.indexOf(1);
  s.e[i] = 2;
  const step = guide(p, s);
  assert.equal(step.rule, 'correction');
  assert.equal(step.state.e[i], 0);
  assert.ok(step.target.line);
});
