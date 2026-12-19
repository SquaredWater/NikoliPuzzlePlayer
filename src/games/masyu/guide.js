import { binaryStep, correction, plan, region } from '../guide.js';
import { buildModel, layoutOf } from './model.js';
import { edgeName } from './index.js';

const explanations = {
  degree: '普通格只能有 0 或 2 条线，珍珠格必须有 2 条。数一数还剩哪些方向可走。',
  white: '穿过白珠必须直行。某一侧走不通时，对面也不能走。',
  black: '黑珠处必须转弯，转弯两侧还要各直走一格。靠边或被挡住的方向能走够两格吗？',
  loop: '连接这段线的两端会不会提前闭环，把其他珍珠或线段留在外面？',
  white2: '白珠前后一格至少有一处转弯，不能两边都继续直走。',
  black2: '黑珠的相邻格必须能直行；另一颗黑珠或已有转弯会挡住这条路。',
  trial: '分别假设连接和打叉，沿回路推下去。哪种会违反珍珠的转弯规则，或让回路无法闭合？',
};

export default function guide(p, s) {
  const { width: w, height: h } = p;
  const step = binaryStep(buildModel(w, h, p.pearls), p, s, 'e');
  if (!step) return null;
  const { i, state, value, rule } = step;
  const L = layoutOf(w, h), a = L.ea[i], b = L.eb[i];
  const target = { x: a % w + 0.5, y: Math.floor(a / w) + 0.5, w: +(b === a + 1), h: +(b === a + w),
    line: true, label: edgeName(p, i) };
  if (rule === 'correction') return correction(target, state, s.e[i] === 2 ? '叉号' : '线段');
  const what = rule.startsWith('black') ? '黑珠' : rule.startsWith('white') ? '白珠' : '回路';
  return plan(target, `先看${region(p, a)}附近的${what}走向。`, explanations[rule], state, value ? '连线' : '标 ×', rule);
}
