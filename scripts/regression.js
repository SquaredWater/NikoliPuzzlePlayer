// 复用 smoke.js 的临时 Chrome 配置。BASE_PATH=/dist/ 可检查含缓存版本号的发布产物。
import assert from 'node:assert/strict';
import { GAMES, formatCode } from '../src/games/registry.js';

export async function regression({ port, send, evaluate, sleep, shot, click, text }) {
  const root = new URL(process.env.BASE_PATH || '/', `http://localhost:${port}`);
  const wait = async (test) => {
    for (let i = 0; i < 180; i++) {
      if (await evaluate(test)) return;
      await sleep(60);
    }
    throw new Error(`等待超时：${test}，页面消息：${await text('message')}`);
  };
  const visit = async (page, test) => {
    await send('Page.navigate', { url: new URL(page, root).href });
    await sleep(120);
    await wait(test);
  };
  const viewport = async (width, height, mobile = true) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 5 });
    await sleep(150);
  };
  const key = async (key, code = key) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code });
  };
  const home = () => visit('index.html', `document.querySelectorAll('.game-card svg').length >= 9 && document.querySelector('#daily-play')?.href`);
  const open = (id, code) => visit(`play.html?game=${id}&code=${code}`, `document.getElementById('code')?.value === '${code}' && !document.querySelector('#board.busy')`);
  const stored = () => evaluate(`JSON.parse(localStorage.getItem('nikoli.run.'+document.getElementById('code').value))`);
  const visible = () => evaluate(`getComputedStyle(document.getElementById('message')).visibility === 'visible' && document.getElementById('message').offsetHeight > 0`);
  const box = () => evaluate(`document.getElementById('board').getBoundingClientRect().toJSON()`);
  const fits = async () => {
    const sizes = await evaluate(`(() => {
      const w = document.getElementById('board-wrap');
      return [w.scrollWidth - w.clientWidth, w.scrollHeight - w.clientHeight,
        document.documentElement.scrollWidth - innerWidth,
        document.querySelector('.action-bar').getBoundingClientRect().bottom - innerHeight];
    })()`);
    assert.ok(sizes.every((n) => n <= 1), `初始布局溢出 [盘面宽,盘面高,页面宽,操作栏]：${sizes}`);
  };
  let finger = 0;
  const touch = async (...frames) => {
    finger += 2;
    for (let i = 0; i <= frames.length; i++) {
      const touchPoints = (frames[i] || []).map(([x, y], id) => ({ x: Math.round(x), y: Math.round(y), id: finger + id }));
      const result = await send('Input.dispatchTouchEvent', { type: !i ? 'touchStart' : touchPoints.length ? 'touchMove' : 'touchEnd', touchPoints });
      assert.ok(!result.error, JSON.stringify(result.error));
      await sleep(50);
    }
  };
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await viewport(1366, 768, false);
  await home();
  await shot('home');
  await evaluate(`document.getElementById('code').value='9x9-M-1';document.getElementById('btn-go').click()`);
  assert.match(await text('code-error'), /前缀.*SD-/);
  await open('sudoku', 'SD-9x9-M-123456');
  await fits();
  await key('ArrowRight');
  await key('5', 'Digit5');
  await click('btn-check');
  assert.match(await text('message'), /不符/);
  await evaluate(`window.draws=0;const ctx=document.getElementById('board').getContext('2d');const clear=ctx.clearRect.bind(ctx);ctx.clearRect=(...args)=>{window.draws++;clear(...args)}`);
  await sleep(2900);
  const draws = await evaluate('window.draws');
  await sleep(300);
  assert.equal(await evaluate('window.draws'), draws, '错误闪烁结束后不应反复重绘');
  await evaluate(`document.getElementById('btn-hint').focus()`);
  await key(' ', 'Space');
  assert.match(await text('message'), /1\/4/);
  assert.equal((await stored()).session.state.v[0], 5);
  await key('Escape');
  assert.equal(await text('hint-label'), '提示');
  await click('btn-new');
  await wait(`document.getElementById('code').value !== 'SD-9x9-M-123456' && !document.querySelector('#board.busy')`);
  await evaluate(`document.getElementById('code').value='sd-9×9-m-0123456';document.getElementById('btn-load').click()`);
  await wait(`document.getElementById('code').value === 'SD-9x9-M-123456'`);
  assert.match(await text('status'), /已填 1/);
  assert.ok(await visible());
  await click('btn-undo');
  assert.equal((await stored()).session.state.v[0], 0);
  await evaluate(`document.querySelector('#difficulty [aria-checked=true]').focus()`);
  await key('ArrowLeft');
  await wait(`document.activeElement.dataset.value === 'easy' && !document.querySelector('#board.busy')`);
  await viewport(320, 568);
  await shot('320');
  await fits();
  await click('btn-hint');
  await click('btn-hint');
  await fits();
  await click('btn-hint');
  await evaluate(`document.querySelector('.guide-close').click()`);
  assert.equal((await stored()).session.moves, 0);
  assert.equal(await text('hint-label'), '提示');
  await viewport(568, 320);
  await shot('landscape');
  await fits();
  await viewport(390, 844);
  await open('shikaku', 'SK-30x30-E-1234');
  await fits();
  await shot('large-fit');
  await click('zoom-in');
  assert.ok(await evaluate(`document.getElementById('board-wrap').scrollWidth > document.getElementById('board-wrap').clientWidth`));
  await click('zoom-fit');
  await fits();
  await open('slitherlink', 'SL-7x7-M-1234');
  const rect = await box();
  await touch([[120, 220], [235, 220]], [[75, 220], [295, 220]]);
  assert.ok((await box()).width > rect.width, '双指缩放');
  assert.equal((await stored()).session.moves, 0);
  await click('pan');
  const left = await evaluate(`document.getElementById('board-wrap').scrollLeft`);
  await touch([[260, 225]], [[110, 225]]);
  assert.ok(await evaluate(`document.getElementById('board-wrap').scrollLeft`) > left, '移动模式可以拖动视野');
  assert.equal((await stored()).session.moves, 0);
  await click('zoom-fit');
  await fits();
  const r = await box();
  const u = Math.floor((r.width - 8) / 7.6);
  const pos = (x, y) => [[r.left + 4 + (x + 0.3) * u, r.top + 4 + (y + 0.3) * u]];
  await touch(pos(1, 1), pos(1, 2), pos(1, 3));
  assert.deepEqual((await stored()).session.state.e.flatMap((v, i) => v ? [i] : []), [65, 73]);
  await shot('drag');
  await evaluate(`document.querySelector('#modes button:last-child').click()`);
  await touch(pos(2.5, 2));
  assert.equal((await stored()).session.state.e[16], 2);
  await evaluate(`document.querySelector('[data-theme-toggle]').click()`);
  await sleep(250);
  assert.ok(await evaluate(`document.querySelector('#board-wrap').classList.contains('dark-paper')`));
  await click('opt-dark');
  assert.ok(await evaluate(`!document.querySelector('#board-wrap').classList.contains('dark-paper')`));
  await click('opt-dark');
  for (const game of GAMES) {
    const [width, height] = game.defaultSize;
    const code = formatCode(game.id, { width, height, difficulty: 'medium', seed: 438 });
    await open(game.id, code);
    await fits();
    const initial = (await stored()).session.state;
    for (let stage = 1; stage < 4; stage++) {
      await click('btn-hint');
      assert.ok(await visible());
      assert.ok((await text('message')).includes(`${stage}/4`));
      assert.deepEqual((await stored()).session.state, initial, `${game.id} 提前落笔`);
      await fits();
      if (stage === 2 && game.id === 'sudoku') await shot('reason');
    }
    await shot(`${game.id}-focus`);
    await click('btn-hint');
    const helped = (await stored()).session;
    assert.equal(helped.hintsUsed, 1);
    assert.equal(helped.moves, 1);
    assert.notDeepEqual(helped.state, initial);
    await click('btn-undo');
    assert.deepEqual((await stored()).session.state, initial);
    await click('btn-redo');
    assert.deepEqual((await stored()).session.state, helped.state);
    await click('btn-check');
    assert.ok(await visible());
    assert.match(await text('message'), /没有发现错误/);
    await click('btn-reveal');
    await evaluate(`document.querySelector('#app-dialog .btn.filled').click()`);
    await wait(`document.getElementById('message').classList.contains('success')`);
    assert.equal((await stored()).solved, true);
    assert.equal(await evaluate(`localStorage.getItem('nikoli.completions')`), null);
    console.log('通过：', code);
  }
  // 首先用提示完成一局，再完全用键盘解另一局。撤销/重做不应重复统计。
  await open('sudoku', 'SD-4x4-E-31');
  for (let i = 0; i < 16 && !(await stored()).solved; i++) {
    for (let stage = 1; stage <= 4; stage++) await click('btn-hint');
  }
  assert.ok((await stored()).solved);
  await click('btn-undo');
  await click('btn-redo');
  await open('sudoku', 'SD-4x4-E-32');
  const { givens, solution } = (await stored()).puzzle;
  await key('ArrowRight');
  for (let i = 0; i < 16; i++) {
    if (i) await key('ArrowRight');
    if (i && i % 4 === 0) await key('ArrowDown');
    if (!givens[i]) await key(String(solution[i]), `Digit${solution[i]}`);
  }
  assert.ok((await stored()).solved);
  const records = await evaluate(`JSON.parse(localStorage.getItem('nikoli.completions'))`);
  assert.deepEqual(Object.keys(records), ['SD-4x4-E-31', 'SD-4x4-E-32']);
  assert.equal(records['SD-4x4-E-32'].hints, 0);
  await home();
  await click('history-btn');
  assert.ok(await evaluate(`document.querySelectorAll('#history .history-item').length >= 9`));
  await shot('history');
  await click('stats-btn');
  assert.match(await text('stats'), /50%/);
  assert.match(await text('stats'), /无提示完成率/);
  await shot('history-stats');
  await click('daily-play');
  await wait(`document.getElementById('status')?.textContent.includes('每日挑战')`);
  await click('btn-share');
  await wait(`document.querySelector('#message').textContent.includes('复制')`);
  const url = await evaluate(`document.getElementById('share-link').value`);
  if (url) assert.ok(url.includes(`code=${(await stored()).puzzle.code}`));
}
