import { GAMES, formatCode } from '../games/registry.js';

const RECORDS = 'nikoli.completions';
const DAY = 86400000;
// 只取本地日历日期。以 UTC 计算两个日期相隔的天数，避开夏令时切换。
function dayIndex(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

export function daily(date = new Date()) {
  const day = dayIndex(date);
  const iso = new Date(day * DAY).toISOString().slice(0, 10);
  const game = GAMES[day % GAMES.length];
  const [width, height] = game.defaultSize;
  const code = formatCode(game.id, { width, height, difficulty: 'medium', seed: Number(iso.replaceAll('-', '')) });
  return { game, code, day, iso };
}

export function playLink(game, code) {
  return `play.html?game=${encodeURIComponent(game)}&code=${encodeURIComponent(code)}`;
}

export function clock(ms) {
  const t = Math.floor(ms / 1000);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function completions(store) {
  try {
    const entries = JSON.parse((store ?? localStorage).getItem(RECORDS));
    if (entries && typeof entries === 'object' && !Array.isArray(entries)) return entries;
  } catch { /* 没有可用的本地记录 */ }
  return {};
}

// 每个题号只计首次完成；撤销、重做或重玩不刷纪录。看过完整答案不计入。
export function recordCompletion(session, date = new Date(), store) {
  if (!session.solved || session.revealed) return false;
  try {
    store ??= localStorage;
    const entries = completions(store);
    const { code } = session.puzzle;
    if (entries[code]) return false;
    const today = daily(date);
    entries[code] = {
      ms: Math.round(session.elapsedMs), hints: session.hintsUsed, day: today.code === code ? today.day : null,
    };
    store.setItem(RECORDS, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

export function summary(entries, date = new Date()) {
  const days = new Set();
  let count = 0, total = 0, unassisted = 0, streak = 0;
  const best = new Map();
  for (const [code, item] of Object.entries(entries)) {
    if (!Number.isFinite(item?.ms)) continue;
    count++;
    total += item.ms;
    if (Number.isInteger(item.day)) days.add(item.day);
    if (item.hints) continue;
    unassisted++;
    const group = code.slice(0, code.lastIndexOf('-'));
    if (!best.has(group) || best.get(group).ms > item.ms) best.set(group, { code, ms: item.ms });
  }
  const today = dayIndex(date);
  let cursor = days.has(today) ? today : today - 1;
  while (days.has(cursor--)) streak++;
  return { count, average: count ? total / count : 0, unassisted, streak, best };
}
