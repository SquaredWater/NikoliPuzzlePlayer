// 通用游戏页：play.html?game=<id>[&code=<题号>]
// 负责工具栏、生成（Web Worker）、存档、计时、画布尺寸与指针/键盘事件分发；
// 具体规则与绘制由各游戏的 index.js、view.js 和 guide.js 提供。
import { clock as formatTime, daily, playLink, recordCompletion } from './activity.js';
import { boardViewport } from './viewport.js';
import { drawGuide, setPaper } from './draw.js';
import { recentGames, saveGame } from './archive.js';
import { Session } from '../engine/session.js';
import { actualDifficulty, DIFFICULTIES, DIFFICULTY_LABELS, EXPERT_CANDIDATES, generatePuzzle } from '../engine/generate.js';
import { randomSeed } from '../engine/rng.js';
import { formatCode, getGame, parseCode } from '../games/registry.js';
import { askConfirm, icon, initUi } from './ui.js';
import { loadGame } from './load.js';

const PAD = 4;
const MAX_UNIT = 56;
// 横屏手机：盘面与按键左右并排（断点与 style.css 文末的响应式规则一致）
const sideBySide = window.matchMedia('(orientation: landscape) and (max-height: 560px)');
// 并排时右侧一栏至少留这么宽，放得下数字键盘和操作栏
const TOOLS_MIN_WIDTH = 280;
const PREFS_KEY = 'nikoli.prefs';

const $ = (id) => document.getElementById(id);
const els = {
  title: $('title'),
  size: $('size'),
  difficulty: $('difficulty'),
  code: $('code'),
  status: $('status'),
  message: $('message'),
  canvas: $('board'),
  wrap: $('board-wrap'),
  pad: $('pad'),
  showErrors: $('opt-errors'),
  undo: $('btn-undo'),
  redo: $('btn-redo'),
  rulesPanel: $('rules-panel'),
};
const ctx = els.canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const meta = getGame(params.get('game'));
if (!meta) location.replace('index.html');

let rules = null;
let view = null;
let guide = null;
let guidance = null;
let session = null;
let input = null;
let generating = false;
let flash = null; // { items, until }
let unit = 40;
let lastTick = performance.now();
let lastSolved = false;

initUi();

// ---------------------------------------------------------------------------
// 题目生成
// ---------------------------------------------------------------------------

let worker = null;
let requestSeq = 0;
const pending = new Map();
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const job = pending.get(e.data.id);
    if (!job) return;
    pending.delete(e.data.id);
    if (e.data.error) job.reject(new Error(e.data.error));
    else job.resolve(e.data.puzzle);
  };
  worker.onerror = () => {
    worker = null;
    for (const [, job] of pending) job.fallback();
    pending.clear();
  };
} catch {
  worker = null;
}

function requestPuzzle(p) {
  return new Promise((resolve, reject) => {
    const runLocal = () =>
      setTimeout(() => {
        try {
          resolve(generatePuzzle(rules, p));
        } catch (err) {
          reject(err);
        }
      }, 0);
    if (!worker) return runLocal();
    const id = ++requestSeq;
    pending.set(id, { resolve, reject, fallback: runLocal });
    worker.postMessage({ id, game: meta.id, params: p });
  });
}

async function startNew(p) {
  if (!rules || generating) return;
  const code = formatCode(meta.id, p);
  if (session?.puzzle.code === code) {
    syncSelectors();
    els.code.value = code;
    setMessage('已经在玩这道题了');
    return;
  }
  if (load(code)) {
    showRestored();
    return;
  }
  generating = true;
  setMessage(p.difficulty === 'expert' ? `正在生成 ${EXPERT_CANDIDATES} 道困难题，挑最难的一道…` : '正在生成题目…');
  updateUI();
  draw();
  try {
    const puzzle = await requestPuzzle(p);
    puzzle.code = formatCode(meta.id, puzzle);
    setSession(new Session(rules, puzzle));
    const fallback = actualDifficulty(puzzle);
    if (fallback) {
      setMessage(`这道题在 ${p.width}×${p.height} 上推不出「${DIFFICULTY_LABELS[p.difficulty]}」级别的复杂度，实际接近${DIFFICULTY_LABELS[fallback]}，换个更大的尺寸会更难。`);
    } else {
      setMessage(puzzle.code === daily().code ? '今日挑战 · 完成后计入连续天数' : '新题已就绪');
    }
  } catch (err) {
    setMessage(`生成失败：${err.message}`, 'error');
  } finally {
    generating = false;
  }
  save();
  syncSelectors();
  updateUI();
  layout();
}

function setSession(s) {
  $('share-link').hidden = true;
  viewport.reset();
  useMark = false;
  renderModes();
  session = s;
  lastTick = performance.now();
  lastSolved = s.solved;
  flash = null;
  input = view.createInput(inputApi);
}

async function confirmSwitch() {
  if (!session || session.solved || session.moves === 0) return true;
  if (save()) return true;
  return askConfirm({ title: '进度未能保存', text: '换题后将丢失当前进度。仍要切换吗？', ok: '仍然切换' });
}

function newPuzzleFromSelectors() {
  const [width, height] = els.size.value.split('x').map(Number);
  startNew({ width, height, difficulty: difficultyValue(), seed: randomSeed() });
}

// ---------------------------------------------------------------------------
// 难度分段按钮（值同时反映到 UI 上）
// ---------------------------------------------------------------------------

function renderDifficulty(value) {
  const focused = els.difficulty.contains(document.activeElement);
  els.difficulty.replaceChildren(
    ...DIFFICULTIES.map((d) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.dataset.value = d;
      btn.setAttribute('aria-checked', String(d === value));
      btn.tabIndex = d === value ? 0 : -1;
      const check = icon('check');
      btn.append(check, document.createTextNode(DIFFICULTY_LABELS[d]));
      btn.addEventListener('click', () => selectDifficulty(d));
      return btn;
    }),
  );
  if (focused) els.difficulty.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
}

els.difficulty.addEventListener('keydown', async (e) => {
  const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!delta || generating) return;
  e.preventDefault();
  const i = DIFFICULTIES.indexOf(difficultyValue());
  await selectDifficulty(DIFFICULTIES[(i + delta + DIFFICULTIES.length) % DIFFICULTIES.length]);
  els.difficulty.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
});

function difficultyValue() {
  return els.difficulty.querySelector('[aria-checked="true"]')?.dataset.value || 'medium';
}

async function selectDifficulty(d) {
  const prev = difficultyValue();
  if (generating || d === prev) return;
  renderDifficulty(d);
  if (!(await confirmSwitch())) {
    renderDifficulty(prev);
    return;
  }
  newPuzzleFromSelectors();
}

// ---------------------------------------------------------------------------
// 存档
// ---------------------------------------------------------------------------

function save() {
  if (!session) return true;
  const ok = saveGame(session);
  $('save-warning').hidden = ok;
  return ok;
}

function load(code) {
  const data = recentGames().find(({ puzzle }) => puzzle.game === meta.id && (!code || puzzle.code === code));
  if (!data) return false;
  try {
    setSession(new Session(rules, data.puzzle, data.session));
    return true;
  } catch {
    return false;
  }
}

function showRestored() {
  els.code.value = session.puzzle.code;
  syncSelectors();
  setMessage(session.solved ? '本题已完成，可以换题。' : '已恢复上次的进度');
  save();
  updateUI();
  layout();
}

function loadPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
    if (typeof prefs.darkPaper === 'boolean') $('opt-dark').checked = prefs.darkPaper;
    if (typeof prefs.showErrors === 'boolean') els.showErrors.checked = prefs.showErrors;
  } catch {
    // ignore
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ showErrors: els.showErrors.checked, darkPaper: $('opt-dark').checked }));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 绘制
// ---------------------------------------------------------------------------

function layout() {
  if (!session) {
    draw();
    return;
  }
  const { cols, rows } = view.size(session.puzzle);
  const styles = getComputedStyle(els.wrap);
  const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
  const padTop = parseFloat(styles.paddingTop);
  const padBottom = parseFloat(styles.paddingBottom);
  // 盘面卡片会收缩贴合画布，所以可用宽度取外层面板
  const pane = els.wrap.parentElement;
  const wrapRect = els.wrap.getBoundingClientRect();
  const top = wrapRect.top + window.scrollY + padTop;
  let availW;
  let availH;
  if (sideBySide.matches) {
    // 按键在盘面右侧：宽度要给右栏留位置，高度只受视口限制（盘面必须整个看得见）
    const gap = parseFloat(getComputedStyle(pane).columnGap) || 0;
    availW = pane.clientWidth - TOOLS_MIN_WIDTH - gap - padX - PAD * 2;
    availH = document.documentElement.clientHeight - top - padBottom - 8 - PAD * 2;
  } else {
    availW = pane.clientWidth - padX - PAD * 2;
    // 盘面下方还有消息条、数字键盘和操作栏，把它们的高度从视口里预留出来
    // 给多行推理和收起按钮留出空间，不在提示切换时缩放盘面。
    const reserve = Math.max(0, (pane.clientWidth < 460 ? 52 : 44) - els.message.offsetHeight);
    const below = pane.getBoundingClientRect().bottom - wrapRect.bottom + padBottom + reserve;
    availH = Math.max(168, document.documentElement.clientHeight - top - below - 16 - PAD * 2);
  }
  // 默认总能看到整个盘面；小格子由缩放和移动模式辅助输入。
  const fit = Math.max(2, Math.min(MAX_UNIT, Math.floor(availW / cols), Math.floor(availH / rows)));
  unit = fit * viewport.zoom;
  els.wrap.style.maxWidth = `min(100%, ${Math.max(100, availW) + padX + PAD * 2}px)`;
  els.wrap.style.maxHeight = `${Math.max(100, availH) + padTop + padBottom + PAD * 2}px`;
  const dpr = pixelRatio(cols, rows);
  const cssW = Math.ceil(cols * unit) + PAD * 2;
  const cssH = Math.ceil(rows * unit) + PAD * 2;
  els.canvas.style.width = `${cssW}px`;
  els.canvas.style.height = `${cssH}px`;
  els.canvas.width = Math.round(cssW * dpr);
  els.canvas.height = Math.round(cssH * dpr);
  draw();
}

function pixelRatio(cols, rows) {
  return Math.min(window.devicePixelRatio || 1, 4096 / (Math.max(cols, rows) * unit + PAD * 2 + 1));
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
  els.canvas.classList.toggle('busy', generating);
  els.wrap.classList.toggle('busy', generating);
  if (!session) return;
  if (flash && performance.now() >= flash.until) flash = null;
  const { cols, rows } = view.size(session.puzzle);
  const dpr = pixelRatio(cols, rows);
  ctx.setTransform(dpr, 0, 0, dpr, PAD * dpr, PAD * dpr);
  ctx.save();
  view.draw(ctx, {
    puzzle: session.puzzle,
    state: session.state,
    unit,
    showErrors: els.showErrors.checked,
    wrong: flash?.items ?? null,
    ui: input.ui,
    solved: session.solved,
  });
  ctx.restore();
  if (guidance?.stage === 3) drawGuide(ctx, guidance.step.target, unit);
  // 闪烁的标记消失后重画一次，清掉红色标记
  clearTimeout(flashTimer);
  if (flash) flashTimer = setTimeout(draw, Math.max(0, flash.until - performance.now()) + 16);
}
let flashTimer = 0;

// ---------------------------------------------------------------------------
// 界面状态
// ---------------------------------------------------------------------------

function setMessage(text, kind = '') {
  if (guidance && kind !== 'guide') {
    guidance = null;
    $('hint-label').textContent = '提示';
    $('btn-hint').title = '先给思路，不直接填入';
    draw();
  }
  els.message.replaceChildren();
  els.message.className = text ? kind : 'empty';
  if (!text) return;
  els.message.append(icon(kind === 'success' ? 'checkAll' : kind === 'error' ? 'error' : 'info'), document.createTextNode(text));
}

function statusChip(text, iconName, extra = '') {
  const chip = document.createElement('span');
  chip.className = `chip${extra ? ` ${extra}` : ''}`;
  if (iconName) chip.append(icon(iconName));
  chip.append(document.createTextNode(text));
  return chip;
}

function updateStatus() {
  if (!session) {
    els.status.replaceChildren();
    return;
  }
  const p = session.puzzle;
  const chips = [
    statusChip(`${p.width}×${p.height} · ${DIFFICULTY_LABELS[p.difficulty]}`, 'grid'),
    statusChip(formatTime(session.elapsedMs), 'timer', 'tonal'),
    statusChip(`步数 ${session.moves}`, null, 'minor'),
    statusChip(`提示 ${session.hintsUsed}`),
  ];
  const fallback = actualDifficulty(p);
  if (fallback) chips.splice(1, 0, statusChip(`实际约${DIFFICULTY_LABELS[fallback]}`, 'info'));
  const progress = session.progress();
  if (progress) chips.push(statusChip(progress));
  if (p.code === daily().code) chips.push(statusChip('每日挑战'));
  if (session.revealed) chips.push(statusChip('已看答案', 'eye', 'warn'));
  els.status.replaceChildren(...chips);
}

function renderPad() {
  els.pad.replaceChildren();
  if (!session || !view.pad) return;
  for (const item of view.pad(session.puzzle, input.ui)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pad-key';
    if (item.title) btn.title = item.title;
    if (item.active) btn.classList.add('active');
    if (item.icon) btn.append(icon(item.icon));
    btn.append(document.createTextNode(item.label));
    if (item.icon || item.label.length > 1) btn.classList.add('wide');
    btn.disabled = generating || session.solved;
    btn.addEventListener('click', () => {
      if (inputLocked()) return;
      input.key({ key: item.key, fromPad: true, shiftKey: false, ctrlKey: false });
      renderPad();
    });
    els.pad.append(btn);
  }
}

function updateUI() {
  const busy = generating || !session;
  for (const el of [els.size, $('btn-new'), $('btn-load')]) el.disabled = generating || !rules;
  els.difficulty.setAttribute('aria-disabled', String(generating));
  els.undo.disabled = busy || !session.canUndo;
  els.redo.disabled = busy || !session.canRedo;
  for (const id of ['btn-reset', 'btn-check', 'btn-hint', 'btn-reveal', 'btn-copy', 'btn-share']) $(id).disabled = busy;
  if (session && document.activeElement !== els.code) els.code.value = session.puzzle.code;
  updateStatus();
  renderPad();
}

function syncSelectors() {
  if (!session) return;
  const { width, height, difficulty } = session.puzzle;
  const value = `${width}x${height}`;
  if (![...els.size.options].some((o) => o.value === value)) els.size.add(new Option(`${width}×${height}`, value));
  els.size.value = value;
  renderDifficulty(difficulty);
}

function afterAction(message) {
  flash = null;
  if (message !== undefined) setMessage(message);
  if (session.solved && !lastSolved) {
    recordCompletion(session);
    const extra = session.revealed
      ? '（已看答案）'
      : `用时 ${formatTime(session.elapsedMs)}，步数 ${session.moves}，提示 ${session.hintsUsed} 次`;
    setMessage(`完成！${extra}`, 'success');
  }
  lastSolved = session.solved;
  save();
  updateUI();
  draw();
}

// ---------------------------------------------------------------------------
// 输入
// ---------------------------------------------------------------------------

function inputLocked() {
  return !session || generating || session.solved;
}

const inputApi = {
  puzzle: () => session.puzzle,
  state: () => session.state,
  /** 提交新盘面；返回是否有变化。 */
  apply(next, message) {
    if (inputLocked()) return false;
    const changed = session.apply(next);
    if (changed || message !== undefined) afterAction(changed && message === undefined ? '' : message);
    return changed;
  },
  redraw: () => {
    draw();
    renderPad();
  },
  message: (text, kind) => setMessage(text, kind),
};

function boardPoint(e) {
  const rect = els.canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left - PAD) / unit, y: (e.clientY - rect.top - PAD) / unit };
}

const modes = {
  slitherlink: ['画线', '标 ×'], masyu: ['画线', '标 ×'], akari: ['放灯', '打点'],
  hitori: ['涂黑', '画圈'], nurikabe: ['涂黑', '打点'],
};
let useMark = false;
function renderModes() {
  const group = $('modes');
  const labels = modes[meta.id];
  if (!labels) return;
  group.hidden = false;
  if (!group.childElementCount) {
    labels.forEach((label, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.onclick = () => { useMark = !!i; renderModes(); };
      group.append(btn);
    });
  }
  [...group.children].forEach((btn, i) => btn.setAttribute('aria-pressed', String(!!i === useMark)));
}

function eventInfo(e) {
  return { button: useMark ? 2 : e.button, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey || e.metaKey, pointerType: e.pointerType };
}

const viewport = boardViewport(els.canvas, els.wrap, {
  layout,
  down(e) {
    if (inputLocked()) {
      if (session?.solved) setMessage('本题已完成，可以换题，或重置盘面后再玩。', 'success');
      return;
    }
    input.down(boardPoint(e), eventInfo(e));
  },
  move(e) { if (!inputLocked()) input.move?.(boardPoint(e), eventInfo(e)); },
  up(e) { if (!inputLocked()) input.up?.(boardPoint(e), eventInfo(e)); },
  cancel() { input?.cancel?.(); },
});

function doUndo() {
  if (session && !generating && session.undo()) afterAction('');
}

function doRedo() {
  if (session && !generating && session.redo()) afterAction('');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && guidance && !$('app-dialog')?.open) closeGuide();
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (document.getElementById('app-dialog')?.open) return;
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      e.preventDefault();
      doRedo();
    }
    return;
  }
  if (e.target !== els.canvas && e.target !== document.body) return;
  if (inputLocked() || !input.key) return;
  if (input.key({ key: e.key, code: e.code, shiftKey: e.shiftKey, ctrlKey: false, fromPad: false })) {
    e.preventDefault();
    renderPad();
  }
});

els.undo.addEventListener('click', doUndo);
els.redo.addEventListener('click', doRedo);

$('btn-new').addEventListener('click', async () => {
  if (await confirmSwitch()) newPuzzleFromSelectors();
});

els.size.addEventListener('change', async () => {
  if (await confirmSwitch()) newPuzzleFromSelectors();
  else syncSelectors();
});

$('btn-reset').addEventListener('click', () => {
  if (!session || generating) return;
  afterAction(session.reset() ? '盘面已清空（可撤销）' : '盘面已经是空的');
});

$('btn-check').addEventListener('click', () => {
  if (!session || generating) return;
  const wrong = session.findWrong();
  if (wrong.length) {
    flash = { items: wrong, until: performance.now() + 2500 };
    setMessage(`有 ${wrong.length} 处与答案不符（红色标出）`, 'error');
  } else {
    setMessage(session.solved ? '已经完成了！' : '目前没有发现错误（不检查辅助标记）');
  }
  draw();
});

function closeGuide() {
  setMessage('');
  els.canvas.focus({ preventScroll: true });
}

function showGuide() {
  const { step, stage } = guidance;
  const { target } = step;
  const label = ['', '看理由', '看位置', step.rule === 'correction' ? '纠正' : '填一步'][stage];
  const text = ['', step.focus, step.reason, `看橙框标出的位置：${target.label}。`][stage];
  setMessage(`${stage}/4 · ${text}`, 'guide');
  const cancel = document.createElement('button');
  cancel.className = 'guide-close';
  cancel.type = 'button';
  cancel.setAttribute('aria-label', '收起提示');
  cancel.textContent = '×';
  cancel.onclick = closeGuide;
  els.message.append(cancel);
  $('hint-label').textContent = label;
  $('btn-hint').title = stage < 3 ? label : '应用这一步（可以撤销）';
  if (stage === 3 && viewport.zoom > 1) {
    const { cols, rows } = view.size(session.puzzle);
    viewport.center((target.x + target.w / 2) / cols, (target.y + target.h / 2) / rows);
  }
  draw();
}

$('btn-hint').addEventListener('click', () => {
  if (inputLocked()) {
    if (session && session.solved) setMessage('本题已经完成了');
    return;
  }
  if (!guidance) {
    const step = guide(session.puzzle, session.state);
    if (!step) return setMessage('当前没有可用的推理步骤，可以先检查盘面。');
    guidance = { step, stage: 1 };
    flash = null;
    session.hintsUsed++;
    save();
    updateStatus();
  } else if (guidance.stage === 3) {
    const { step } = guidance;
    if (session.apply(step.state)) afterAction(`4/4 · ${step.message}`);
    return;
  } else {
    guidance.stage++;
  }
  showGuide();
});

$('btn-reveal').addEventListener('click', async () => {
  if (!session || generating) return;
  if (!(await askConfirm({ title: '显示完整答案？', text: '看答案后本题仍可撤销恢复，但会计入“已看答案”。', ok: '显示答案' }))) return;
  session.reveal();
  afterAction('已显示答案（可撤销）');
});

async function loadCode(text) {
  if (generating || !rules) return;
  const parsed = parseCode(text, meta.id);
  if (parsed.error) {
    setMessage(parsed.error, 'error');
    return;
  }
  if (!(await confirmSwitch())) return;
  if (parsed.game !== meta.id) {
    location.href = playLink(parsed.game, formatCode(parsed.game, parsed));
    return;
  }
  els.code.value = formatCode(meta.id, parsed);
  startNew(parsed);
}

$('btn-load').addEventListener('click', () => loadCode(els.code.value));
els.code.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadCode(els.code.value);
});

$('btn-copy').addEventListener('click', async () => {
  if (!session) return;
  try {
    await navigator.clipboard.writeText(session.puzzle.code);
    setMessage(`已复制题号 ${session.puzzle.code}`);
  } catch {
    els.code.select();
    setMessage('无法访问剪贴板，请手动复制题号');
  }
});

$('btn-share').addEventListener('click', async () => {
  if (!session) return;
  const url = new URL(playLink(meta.id, session.puzzle.code), location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    setMessage('已复制分享链接，只包含题号，不包含作答进度。');
  } catch {
    const field = $('share-link');
    field.hidden = false;
    field.value = url;
    field.select();
    setMessage('请手动复制已选中的链接');
  }
});

$('btn-rules').addEventListener('click', () => {
  const panel = els.rulesPanel;
  panel.open = true;
  panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  panel.querySelector('summary').focus({ preventScroll: true });
});

function updatePaper() {
  const dark = $('opt-dark').checked && document.documentElement.dataset.theme === 'dark';
  setPaper(dark);
  els.wrap.classList.toggle('dark-paper', dark);
  draw();
}
$('opt-dark').addEventListener('change', () => { savePrefs(); updatePaper(); });
window.addEventListener('themechange', updatePaper);

els.showErrors.addEventListener('change', () => {
  savePrefs();
  draw();
});

// ---------------------------------------------------------------------------
// 计时与启动
// ---------------------------------------------------------------------------

setInterval(() => {
  const now = performance.now();
  const delta = now - lastTick;
  lastTick = now;
  if (session && !generating && !session.solved && document.visibilityState === 'visible') {
    session.elapsedMs += delta;
    const timer = els.status.querySelector('.tonal');
    if (timer) timer.lastChild.textContent = formatTime(session.elapsedMs);
  }
}, 500);

document.addEventListener('visibilitychange', () => {
  lastTick = performance.now();
  if (document.visibilityState === 'hidden') save();
});
window.addEventListener('pagehide', save);

// 手机上滚动页面时地址栏收起、点输入框时键盘弹出，都会改变视口高度并触发 resize。
// 这两种情况下重新排版会让盘面忽大忽小，所以触屏设备上宽度没变、高度只是小幅变化（或正在输入）时不重排。
const coarsePointer = window.matchMedia('(pointer: coarse)');
let layoutW = window.innerWidth;
let layoutH = window.innerHeight;
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const typing = document.activeElement instanceof HTMLInputElement;
  if (coarsePointer.matches && w === layoutW && (typing || Math.abs(h - layoutH) < 120)) return;
  layoutW = w;
  layoutH = h;
  layout();
}
window.addEventListener('resize', onResize);
sideBySide.addEventListener('change', layout);

function fillList(el, lines) {
  el.replaceChildren(
    ...lines.map((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }),
  );
}

async function init() {
  updateUI();
  document.title = `${meta.name} ${meta.en}`;
  const en = document.createElement('span');
  en.className = 'app-bar-subtitle';
  en.textContent = meta.en;
  els.title.replaceChildren(meta.name, en);
  [rules, view, guide] = await Promise.all([
    loadGame(meta.id, 'index').then((m) => m.default),
    loadGame(meta.id, 'view').then((m) => m.default),
    loadGame(meta.id, 'guide').then((m) => m.default),
  ]);
  fillList($('rules'), meta.rules);
  fillList($('controls'), view.controls || []);
  for (const [w, h] of meta.sizes) els.size.add(new Option(`${w}×${h}`, `${w}x${h}`));
  renderDifficulty('medium');
  els.size.value = `${meta.defaultSize[0]}x${meta.defaultSize[1]}`;
  loadPrefs();
  updatePaper();

  const code = params.get('code');
  if (code) {
    history.replaceState(null, '', `play.html?game=${meta.id}`);
    const parsed = parseCode(code, meta.id);
    if (!parsed.error && parsed.game === meta.id) return startNew(parsed);
    if (load()) showRestored();
    else updateUI();
    setMessage(parsed.error || '题号与当前游戏不符，请检查后重新载入', 'error');
    els.code.value = code;
    return;
  }
  if (load()) return showRestored();
  const [width, height] = meta.defaultSize;
  startNew({ width, height, difficulty: 'medium', seed: randomSeed() });
}

if (meta) init();
