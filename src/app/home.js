import { clock, completions, daily, playLink, summary } from './activity.js';
import { preview } from './previews.js';
import { MAX_GAMES, recentGames } from './archive.js';
import { GAMES, getGame, parseCode } from '../games/registry.js';
import { DIFFICULTY_LABELS } from '../engine/generate.js';
import { icon, initUi } from './ui.js';

initUi();

let recent;
function savedInfo(id) {
  const data = recent.find(({ puzzle }) => puzzle.game === id);
  if (!data) return null;
  const p = data.puzzle;
  const what = `${p.width}×${p.height} ${DIFFICULTY_LABELS[p.difficulty]}`;
  if (data.session.revealed) return { done: false, text: `已看答案 ${what}` };
  return data.solved ? { done: true, text: `已完成 ${what}` } : { done: false, text: `继续 ${what}` };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const list = document.getElementById('games');
function renderGames() {
  list.replaceChildren();
  GAMES.forEach((game, index) => {
    const card = el('a', 'game-card');
    card.href = `play.html?game=${game.id}`;

    const avatar = el('span', 'game-avatar');
    avatar.append(preview(game.id));
    avatar.style.setProperty('--hue', String(Math.round(220 + (index * 360) / GAMES.length) % 360));
    avatar.setAttribute('aria-hidden', 'true');
    const names = el('div');
    names.append(el('div', 'game-title', game.name), el('div', 'game-en', game.en));
    const head = el('div', 'game-head');
    head.append(avatar, names, el('span', 'game-prefix', game.prefix));

    const foot = el('div', 'game-foot');
    foot.append(el('span', 'game-meta', game.sizes.map(([w, h]) => `${w}×${h}`).join(' · ')));
    const info = savedInfo(game.id);
    if (info) {
      const saved = el('span', `game-saved${info.done ? ' done' : ''}`);
      saved.append(icon(info.done ? 'check' : 'bookmark'), info.text);
      foot.append(saved);
    }

    card.append(head, el('p', 'game-intro', game.intro), foot);
    list.append(card);
  });
}

const form = document.getElementById('code-form');
const codeInput = document.getElementById('code');
const codeError = document.getElementById('code-error');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const parsed = parseCode(codeInput.value);
  if (parsed.error) {
    codeError.textContent = parsed.error;
    codeInput.setAttribute('aria-invalid', 'true');
    return;
  }
  location.href = `play.html?game=${parsed.game}&code=${encodeURIComponent(codeInput.value.trim())}`;
});
codeInput.addEventListener('input', () => {
  codeError.textContent = '';
  codeInput.removeAttribute('aria-invalid');
});

const $ = (id) => document.getElementById(id);
const describe = (p) => `${getGame(p.game).name} · ${p.width}×${p.height} ${DIFFICULTY_LABELS[p.difficulty]}`;

function renderActivity() {
  const today = daily();
  const records = completions();
  const stats = summary(records);
  const saved = recent.find((d) => d.puzzle.code === today.code);
  $('today').textContent = today.iso;
  $('today').dateTime = today.iso;
  $('challenge').replaceChildren(preview(today.game.id), el('strong', '', describe(parseCode(today.code))));
  $('daily-play').textContent = records[today.code] ? '已完成 · 回顾' : saved?.session.revealed ? '已看答案' : saved ? '继续挑战' : '开始挑战';
  $('daily-play').href = playLink(today.game.id, today.code);
  $('streak').textContent = `连续完成 ${stats.streak} 天`;
  const active = recent.find((d) => !d.solved && d.session.moves);
  $('resume').hidden = !active;
  if (active) {
    $('resume').textContent = `继续${getGame(active.puzzle.game).name} · ${clock(active.session.elapsedMs)}`;
    $('resume').href = playLink(active.puzzle.game, active.puzzle.code);
  }
  $('history').replaceChildren(el('p', 'supporting', `本机保留最近 ${MAX_GAMES} 道题。点击题目可恢复盘面及最近的操作。`));
  if (!recent.length) $('history').append(el('p', '', '还没有游玩记录。'));
  for (const { puzzle: p, session, solved } of recent) {
    const link = el('a', 'history-item');
    link.href = playLink(p.game, p.code);
    const status = session.revealed ? '已看答案' : solved ? '已完成' : '继续';
    link.append(el('strong', '', describe(p)), el('span', 'supporting', p.code),
      el('span', '', `${status} · ${clock(session.elapsedMs)} · ${session.moves} 步`));
    $('history').append(link);
  }
  const rate = stats.count ? Math.round(100 * stats.unassisted / stats.count) + '%' : '—';
  const metrics = el('div', 'metrics');
  for (const [label, value] of [['完成题目', stats.count], ['平均用时', stats.count ? clock(stats.average) : '—'], ['无提示完成率', rate], ['连续挑战', `${stats.streak} 天`]]) {
    const item = el('div');
    item.append(el('span', 'supporting', label), el('strong', '', value));
    metrics.append(item);
  }
  $('stats').replaceChildren(metrics, el('p', 'supporting', '每个题号只统计首次完成，不含看过答案的对局。每日挑战按本地日期更新。'));
  if (stats.best.size) $('stats').append(el('h3', '', '无提示最佳用时'));
  for (const { code, ms } of stats.best.values()) {
    $('stats').append(el('p', '', `${describe(parseCode(code))}　${clock(ms)}`));
  }
}

for (const panel of ['history', 'stats']) {
  $(panel + '-btn').onclick = () => {
    const show = $(panel).hidden;
    for (const id of ['history', 'stats']) {
      $(id).hidden = id !== panel || !show;
      $(id + '-btn').setAttribute('aria-expanded', String(!$(id).hidden));
    }
  };
}

function refresh() {
  recent = recentGames();
  renderGames();
  renderActivity();
}
refresh();
window.addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if ($('today').dateTime !== daily().iso) refresh(); }, 30000);
