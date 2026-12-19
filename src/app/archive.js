// 每个规范题号一个存档。旧版按游戏保存的记录在下次成功写入时迁移。
import { formatCode, parseCode } from '../games/registry.js';

const PREFIX = 'nikoli.run.';
const TARGET_CHARS = 100000;
const LEGACY = 'nikoli.save.';
export const MAX_GAMES = 18;

function read(store, key) {
  try {
    const data = JSON.parse(store.getItem(key));
    const p = data.puzzle;
    const code = formatCode(p.game, p);
    if (parseCode(code).error || !data.session?.state || (key !== PREFIX + code && key !== LEGACY + p.game)) return null;
    p.code = code;
    return data;
  } catch {
    return null;
  }
}

export function recentGames(store) {
  try {
    store ??= localStorage;
    const list = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key.startsWith(PREFIX) && !key.startsWith(LEGACY)) continue;
      const data = read(store, key);
      if (data) list.push(data);
    }
    return list.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function saveGame(session, store) {
  try {
    store ??= localStorage;
    const { puzzle, solved } = session;
    const key = PREFIX + puzzle.code;
    const first = store.getItem(key) === null;
    const data = { puzzle, solved, savedAt: Date.now(), session: session.toJSON() };
    // 限制磁盘上的快照体积，优先保存盘面和最近的撤销/重做，不动内存中的完整历史。
    const { undoStack, redoStack } = data.session;
    const estimate = Math.ceil(TARGET_CHARS / JSON.stringify(data.session.state).length);
    let count = Math.min(estimate, Math.max(undoStack.length, redoStack.length));
    while (true) {
      data.session.undoStack = count ? undoStack.slice(-count) : [];
      data.session.redoStack = count ? redoStack.slice(-count) : [];
      const json = JSON.stringify(data);
      if (json.length <= TARGET_CHARS || !count) {
        try {
          store.setItem(key, json);
          break;
        } catch (err) {
          if (!count || err.name !== 'QuotaExceededError') throw err;
        }
      }
      count = Math.floor(count / 2);
    }
    if (first) {
      const legacy = LEGACY + puzzle.game;
      if (read(store, legacy)?.puzzle.code === puzzle.code) store.removeItem(legacy);
      const older = recentGames(store).filter((d) => d.puzzle.code !== puzzle.code);
      for (const { puzzle: p } of older.slice(MAX_GAMES - 1)) {
        store.removeItem(PREFIX + p.code);
        if (read(store, LEGACY + p.game)?.puzzle.code === p.code) store.removeItem(LEGACY + p.game);
      }
    }
    return true;
  } catch {
    return false;
  }
}
