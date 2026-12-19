import { nextDeduction } from '../../engine/logic.js';
import { buildModel, digitAt, layoutOf, setDigit } from './index.js';
import { cell, correction, plan } from '../guide.js';

export default function guide(p, s) {
  const n = p.width;
  const bad = s.v.findIndex((v, i) => v && v !== p.solution[i]);
  if (bad >= 0) return correction(cell(p, bad), setDigit(p, s, bad, 0), '填数');
  const board = p.givens.map((_, i) => digitAt(p, s, i));
  const step = nextDeduction(buildModel(n, board), () => {});
  if (!step) return null;
  const { index: i, value, rule, trace } = step;
  const L = layoutOf(n);
  const box = L.boxOf(i);
  const target = cell(p, i);
  let focus = `先看第 ${box + 1} 宫（从左到右、从上到下编号）。`;
  let reason = '检查同行、同列和同宫已有的数，排除后有一格只剩一个候选。';
  const used = new Set(L.peers[i].map((j) => board[j]).filter(Boolean));
  if (used.size === n - 1) {
    reason = `有一格的行、列、宫已出现 ${[...used].sort().join('、')}，还缺哪个数？`;
  } else if (rule === 'hiddenSingles') {
    const unit = L.units.findIndex((xs) => xs.includes(i) && xs.every((j) => j === i || board[j] || L.peers[j].some((k) => board[k] === value + 1)));
    if (unit >= 0) {
      const where = `第 ${unit % n + 1} ${['行', '列', '宫'][Math.floor(unit / n)]}`;
      const empty = L.units[unit].filter((j) => !board[j]).length;
      focus = `先看${where}，找只能放在一个位置的数。`;
      reason = `${where}有 ${empty} 个空格。划去同行、同列或同宫已有 ${value + 1} 的位置，还剩几格能放它？`;
    }
  }
  if (trace.includes('trial')) reason = '逐个假设候选数，用行、列、宫的排除法继续推理；导致无解的候选可以删掉。';
  else if (trace.includes('nakedSubsets')) reason = '找两个或三个格子共用的等量候选，把这些数从同一单元的其他格中排除，再看唯一候选。';
  else if (trace.includes('lockedCandidates')) reason = '检查宫与行列的交界处。若某个数只能在交界处出现，就能从该行列或宫的其余格排除它。';
  return plan(target, focus, reason, setDigit(p, s, i, value + 1), `填 ${value + 1}`, rule);
}
