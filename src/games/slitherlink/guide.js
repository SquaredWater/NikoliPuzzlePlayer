import { binaryStep, cell, correction, plan, region } from '../guide.js';
import { buildModel, geometry } from './model.js';

const explanations = {
  counting: '对照数字还缺几条边，再数端点的出路。每个格点只能连接 0 或 2 条线。',
  closedLoop: '已有回路闭合，回路以外不能再有其他线段。',
  threes: '观察相邻或对角的两个 3。各自只能缺一条边，共用的格点又不能分岔。',
  cellCorners: '列出满足数字的四边组合，再排除会让角点断头或分岔的画法。',
  noSmallLoop: '试着连接线段的两端，检查是否会在满足其他数字前提前闭环。',
  trial: '分别假设画线和打叉，沿格点继续推理。哪种会让数字无法满足、出现断头或提前闭环？',
};

export default function guide(p, s) {
  const { width: w, height: h, clues } = p;
  const step = binaryStep(buildModel(w, h, clues), p, s, 'e');
  if (!step) return null;
  const { i, rule, value, state } = step;
  const g = geometry(w, h);
  const start = g.edgeVerts[2 * i];
  const x = start % (w + 1), y = Math.floor(start / (w + 1));
  const horizontal = i < g.nH;
  const label = `第 ${y + 1} 行第 ${x + 1} 个格点${horizontal ? '向右' : '向下'}`;
  const target = { x: x + 0.3, y: y + 0.3, w: +horizontal, h: +!horizontal, label, line: true };
  if (rule === 'correction') return correction(target, state, s.e[i] === 2 ? '叉号' : '线段');
  let focus = `检查盘面${region(p, Math.min(y, h - 1) * w + Math.min(x, w - 1))}的格点和线段。`;
  let reason = explanations[rule];
  if (rule === 'counting') {
    for (const j of g.edgeCells.slice(2 * i, 2 * i + 2)) {
      if (j < 0 || clues[j] < 0) continue;
      const edges = Array.from(g.cellEdges.slice(4 * j, 4 * j + 4), (e) => s.e[e]);
      const need = clues[j] - edges.filter((v) => v === 1).length;
      const open = edges.filter((v) => !v).length;
      if (need !== 0 && need !== open) continue;
      focus = `看看${cell(p, j).label}的数字 ${clues[j]}。`;
      reason = need === 0 ? `已有线段数和数字相等。剩下的 ${open} 条边还能画线吗？` :
        `周围还差 ${need} 条线，恰有 ${open} 条边未定。有哪条边可以不画吗？`;
      break;
    }
  }
  return plan(target, focus, reason, state, value ? '画线' : '标 ×', rule);
}
