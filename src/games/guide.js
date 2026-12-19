import { nextDeduction } from '../engine/logic.js';

// 四级提示共用的描述。target 使用与视图相同的格坐标，线段用两个端点描述。
// plan 中的 state 是建议提交的不可变新状态；前三次点击都不写入盘面。
export function cell(p, i) {
  const x = i % p.width, y = Math.floor(i / p.width);
  return { x, y, w: 1, h: 1, label: `第 ${y + 1} 行第 ${x + 1} 列` };
}

export function region(p, i) {
  const r = Math.floor(i / p.width), c = i % p.width;
  const row = r < p.height / 3 ? '上' : r >= 2 * p.height / 3 ? '下' : '中';
  const col = c < p.width / 3 ? '左' : c >= 2 * p.width / 3 ? '右' : '';
  return row === '中' && col ? col + '侧' : col + row + '部';
}

export function plan(target, focus, reason, state, action, rule) {
  return { target, focus, reason, state, message: `${target.label}：${action}`, rule };
}

// 先纠正一处与唯一解冲突的落笔或确定性标记，而不是基于错误前提继续推理。
export function correction(target, state, name) {
  return plan(target, `先检查已有的${name}。`, `有一处${name}与唯一解不符。先撤掉这一处，再从其余线索推理。`,
    state, `已撤掉一处${name}`, 'correction');
}

export function change(s, key, i, value) {
  const items = s[key].slice();
  items[i] = value;
  return { ...s, [key]: items };
}

// 黑/白、线/叉、灯/点都用 1 表示肯定，2 表示否定，0 表示尚未决定。
export function binaryStep(model, p, s, key, cells) {
  const a = s[key];
  const wrong = a.findIndex((v, i) => v && (v === 1) !== !!p.solution[i]);
  if (wrong >= 0) return { i: wrong, state: change(s, key, wrong, 0), rule: 'correction' };
  const step = nextDeduction(model, (D) => {
    for (let v = 0; v < model.size; v++) {
      const entry = a[cells ? cells[v] : v];
      if (entry) D.set(v, entry === 1 ? 1 : 0);
    }
  });
  if (!step) return null;
  const i = cells ? cells[step.index] : step.index;
  return { ...step, i, state: change(s, key, i, step.value ? 1 : 2) };
}
