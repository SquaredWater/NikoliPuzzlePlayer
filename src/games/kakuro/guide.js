import { isSingle, nextDeduction } from '../../engine/logic.js';
import { buildModel, combos } from './model.js';
import { setDigit, structOf } from './index.js';
import { cell, correction, plan } from '../guide.js';

export default function guide(p, s) {
  const bad = s.v.findIndex((v, i) => v && v !== p.solution[i]);
  if (bad >= 0) return correction(cell(p, bad), setDigit(p, s, bad, 0), '填数');
  const S = structOf(p);
  const step = nextDeduction(buildModel(S, S.sums), (D) => {
    S.cells.forEach((i, v) => { if (s.v[i]) D.set(v, s.v[i] - 1); });
  });
  if (!step) return null;
  const { index, value, rule } = step;
  const i = S.cells[index];
  const [a, b] = S.runOf[index];
  const remaining = (k) => {
    const vs = S.runs[k].vars.map((v) => s.v[S.cells[v]]);
    const length = vs.filter((d) => !d).length;
    const sum = S.sums[k] - vs.reduce((x, y) => x + y, 0);
    const used = vs.reduce((m, v) => v ? m | (1 << (v - 1)) : m, 0);
    const allowed = combos(length, sum).filter((m) => !(m & used)).reduce((m, v) => m | v, 0);
    return { label: `${length} 格凑 ${sum}`, allowed };
  };
  const across = remaining(a), down = remaining(b);
  let how = '对照两组不重复的组合，找唯一交集。';
  if (!isSingle(across.allowed & down.allowed)) how = '逐格对照交叉段，排除凑不成总和的排列。';
  if (step.trace.includes('trial')) how = '试填各候选数，排除会使某段凑不出总和或出现重复的选项。';
  const reason = `横向还需 ${across.label}，纵向还需 ${down.label}。${how}`;
  return plan(cell(p, i), `留意横和 ${S.sums[a]} 与纵和 ${S.sums[b]} 的交叉处。`, reason,
    setDigit(p, s, i, value + 1), `填 ${value + 1}`, rule);
}
