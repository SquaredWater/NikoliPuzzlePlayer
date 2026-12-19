import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, daily, playLink, completions, recordCompletion, summary } from '../src/app/activity.js';
import { saveGame, recentGames, MAX_GAMES } from '../src/app/archive.js';
import { Session } from '../src/engine/session.js';
import { formatCode, parseCode } from '../src/games/registry.js';
import sudoku from '../src/games/sudoku/index.js';
import slitherlink from '../src/games/slitherlink/view.js';
import { geometry } from '../src/games/slitherlink/index.js';

class Storage {
  data = new Map();
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i]; }
  getItem(k) { return this.data.get(k) ?? null; }
  setItem(k, v) { this.data.set(k, v); }
  removeItem(k) { this.data.delete(k); }
}

function game(seed) {
  const p = sudoku.generate({ width: 4, height: 4, difficulty: 'easy', seed });
  p.code = formatCode(p.game, p);
  return new Session(sudoku, p);
}

test('题号：缺少前缀时给出示例，游戏内的缩写统一到标准题号', () => {
  assert.match(parseCode('9x9-M-1').error, /前缀.*SD-/);
  for (const code of ['sd-9×9-m-001', '9*9-M-1']) {
    assert.equal(formatCode('sudoku', parseCode(code, 'sudoku')), 'SD-9x9-M-1');
  }
});

test('按题号保存，旧版存档在写入成功后才迁移，复原撤销和计时', () => {
  const store = new Storage();
  const a = game(1);
  a.hint();
  a.elapsedMs = 12345;
  const old = { puzzle: a.puzzle, session: a.toJSON(), savedAt: 1 };
  store.setItem('nikoli.save.sudoku', JSON.stringify(old));
  store.setItem('nikoli.run.bad', '{');
  assert.ok(saveGame(game(2), store));
  assert.equal(recentGames(store).length, 2);
  const data = recentGames(store)[1];
  const restored = new Session(sudoku, data.puzzle, data.session);
  assert.deepEqual(restored.toJSON(), a.toJSON());
  assert.ok(saveGame(restored, store));
  assert.equal(store.getItem('nikoli.save.sudoku'), null);
  assert.equal(recentGames(store).length, 2);
  assert.ok(restored.undo());
  for (let i = 3; i <= MAX_GAMES + 2; i++) assert.ok(saveGame(game(i), store));
  assert.equal(recentGames(store).length, MAX_GAMES);
  assert.ok(recentGames(store).some((d) => d.puzzle.seed === MAX_GAMES + 2));
});

test('存储不足时缩减快照，不清空盘面或内存历史；禁止存储时返回失败', () => {
  const s = game(1);
  s.hint();
  const store = new Storage();
  const write = store.setItem.bind(store);
  store.setItem = (k, v) => {
    if (JSON.parse(v).session.undoStack.length) throw Object.assign(new Error(), { name: 'QuotaExceededError' });
    write(k, v);
  };
  assert.ok(saveGame(s, store));
  assert.deepEqual(recentGames(store)[0].session.state, s.state);
  assert.ok(s.canUndo);
  store.setItem = () => { throw new Error('unavailable'); };
  assert.equal(saveGame(s, store), false);
  assert.equal(recentGames(store).length, 1);
});

test('数回：从顶点向下拖两格只影响两条竖边，支持反向擦除、打叉、点按和取消', () => {
  const g = geometry(7, 7);
  let state = { e: Array(g.E).fill(0) };
  const input = slitherlink.createInput({ puzzle: () => ({ width: 7, height: 7 }), state: () => state,
    apply: (next) => { state = next; }, redraw() {} });
  const a = { x: 1.3, y: 1.3 }, b = { x: 1.3, y: 3.3 };
  input.down(a, { button: 0 });
  input.move(b);
  input.up(b);
  assert.deepEqual(state.e.flatMap((x, i) => x ? [i] : []), [g.vEdge(1, 1), g.vEdge(2, 1)]);
  input.down(b, { button: 0 });
  input.up(a);
  assert.ok(!state.e.some(Boolean));
  input.down(a, { button: 2 });
  input.up(b);
  assert.equal(state.e.filter((v) => v === 2).length, 2);
  input.down(a, { button: 0 });
  input.cancel();
  assert.equal(state.e.filter(Boolean).length, 2);
  input.down({ x: 1.8, y: 1.3 }, { button: 0 });
  input.up();
  assert.equal(state.e[g.hEdge(1, 1)], 1);
});

test('每日挑战：本地日历同一天同题，跨月轮换，分享链接仅含游戏与规范题号', () => {
  const a = daily(new Date(2026, 11, 31, 0, 1));
  const b = daily(new Date(2026, 11, 31, 23, 59));
  const c = daily(new Date(2027, 0, 1));
  assert.deepEqual(a, b);
  assert.equal(c.day, a.day + 1);
  assert.notEqual(a.code, c.code);
  assert.equal(parseCode(c.code).game, c.game.id);
  assert.equal(playLink(a.game.id, a.code), `play.html?game=${a.game.id}&code=${a.code}`);
});

test('统计：过滤看答案、去重、按尺寸和难度记个人纪录、连续天数跨月且可中断', () => {
  const store = new Storage();
  const d1 = new Date(2026, 11, 31), d2 = new Date(2027, 0, 1), d3 = new Date(2027, 0, 2);
  const s = { puzzle: daily(d1), elapsedMs: 95100, solved: true, revealed: true, hintsUsed: 0 };
  assert.equal(recordCompletion(s, d1, store), false);
  s.revealed = false;
  assert.ok(recordCompletion(s, d1, store));
  assert.equal(recordCompletion(s, d1, store), false);
  s.puzzle = daily(d2);
  s.hintsUsed = 1;
  s.elapsedMs = 24900;
  assert.ok(recordCompletion(s, d2, store));
  const data = completions(store);
  const a = summary(data, d3);
  assert.equal(a.count, 2);
  assert.equal(a.unassisted, 1);
  assert.equal(clock(a.average), '01:00');
  assert.equal(a.streak, 2);
  assert.equal(a.best.size, 1);
  assert.equal(summary(data, new Date(2027, 0, 3)).streak, 0);
});

test('触摸中途切换双指：放灯、架桥、珍珠标叉都能取消，抬手才提交', async () => {
  for (const id of ['akari', 'hashi', 'masyu']) {
    const view = (await import(`../src/games/${id}/view.js`)).default;
    const rules = (await import(`../src/games/${id}/index.js`)).default;
    const p = rules.generate({ width: 7, height: 7, difficulty: 'easy', seed: 17 });
    const s = new Session(rules, p);
    const input = view.createInput({ puzzle: () => p, state: () => s.state, apply: (next) => s.apply(next), redraw() {} });
    let point = { x: 1, y: 0.5 };
    if (id === 'akari') {
      const i = p.grid.findIndex((v) => v < 0);
      point = { x: i % p.width + 0.5, y: Math.floor(i / p.width) + 0.5 };
    } else if (id === 'hashi') {
      const a = p.islands[p.links[0].a], b = p.islands[p.links[0].b];
      point = { x: (a.c + b.c + 1) / 2, y: (a.r + b.r + 1) / 2 };
    }
    const ev = { button: id === 'masyu' ? 2 : 0, pointerType: 'touch' };
    input.down(point, ev);
    input.move(point);
    input.cancel();
    assert.equal(s.moves, 0, id);
    input.down(point, ev);
    input.up(point);
    assert.equal(s.moves, 1, id);
  }
});
