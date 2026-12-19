import { binaryStep, cell, correction, plan, region } from '../guide.js';
import { buildModel } from './index.js';

const explanations = {
  seenByLamp: '光线会一直走到墙边。已经被灯直接照亮的格子还能再放灯吗？',
  clueCount: '对比墙上数字、已放的灯和剩余空位。若已经满足，或剩余位置刚好够，就能确定邻格。',
  onlySource: '沿横竖两个方向找到墙为止，看看哪个未亮格只剩一个可能的光源。',
  clueCombos: '列出数字墙周围所有放灯组合，排除会造成灯光冲突或其他格无法点亮的组合。',
  lampLookahead: '假设这里有灯，沿光路逐格排除其他灯位，再检查每个数字和未亮格是否仍能满足。',
  trial: '分别假设放灯和打点，再沿光路推理。哪种会造成灯光冲突、数字不符或留下无法照亮的白格？',
};

export default function guide(p, s) {
  const model = buildModel(p.width, p.height, p.grid);
  const S = model.structure;
  const step = binaryStep(model, p, s, 'b', S.cells);
  if (!step) return null;
  const { i, state, value, rule } = step;
  const target = cell(p, i);
  if (rule === 'correction') return correction(target, state, s.b[i] === 2 ? '标记点' : '灯泡');
  let focus = `沿${region(p, i)}的横竖光路检查可能的灯位。`;
  let reason = explanations[rule];
  if (rule === 'clueCount') {
    for (const j of S.clueAdj[step.index]) {
      const clue = S.clues[j];
      const values = clue.nb.map((v) => s.b[S.cells[v]]);
      const left = clue.n - values.filter((v) => v === 1).length;
      const open = values.filter((v) => !v).length;
      if (left !== 0 && left !== open) continue;
      focus = `看${cell(p, clue.cell).label}的数字墙 ${clue.n}。`;
      reason = left === 0 ? `数字已经满足。周围 ${open} 个未标记的白格还能放灯吗？` :
        `墙边还差 ${left} 盏灯，恰好剩 ${open} 个未标记的白格。能空出其中一格吗？`;
      break;
    }
  }
  return plan(target, focus, reason, state, value ? '放灯' : '打点排除灯位', rule);
}
