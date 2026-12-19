import { binaryStep, cell, correction, plan, region } from '../guide.js';
import { buildModel } from './model.js';

const explanations = {
  blackNeighbors: '黑格不能上下左右相邻。检查已涂黑格子四周还没标记的位置。',
  whiteDuplicates: '某个数已经确定保留，同一行或列就不能再保留另一个相同的数。',
  isolation: '黑格不能相邻，白格又要连通。只剩一个可用邻格时，封住它会怎样？',
  necessity: '被涂黑的数字在同行或同列必须有另一个保留的同数，检查最后一个候选。',
  connectivity: '试着封住白格间的狭窄通道，检查是否会把剩余白格分成两块。',
  trial: '分别假设涂黑和保留，再排除重复数字。哪种会让黑格相邻、白格断开或出现不必要的黑格？',
};

export default function guide(p, s) {
  const model = buildModel(p.width, p.numbers);
  const step = binaryStep(model, p, s, 'c');
  if (!step) return null;
  const { i, state, value, rule } = step;
  const target = cell(p, i);
  if (rule === 'correction') return correction(target, state, s.c[i] === 2 ? '圆圈' : '黑格');
  let reason = explanations[rule];
  if (rule === 'patterns') {
    if (!model.same[i].length) reason = `数字 ${p.numbers[i]} 在这一格所在的行、列都没有重复。按“只涂必要格”规则能涂黑吗？`;
    else if (value) reason = '相邻的两个相同数字不能同时涂黑，至少要留一个。同一行或列的第三个相同数字怎么办？';
    else reason = '若一格两边是相同数字，把中间格涂黑就必须保留两边，造成重复。';
  }
  const focus = rule === 'patterns' || rule === 'whiteDuplicates' || rule === 'necessity'
    ? `比较${region(p, i)}数字 ${p.numbers[i]} 所在行、列的重复情况。`
    : `看看${region(p, i)}的黑格和相邻白格。`;
  return plan(target, focus, reason, state, value ? '涂黑' : '画圈保留', rule);
}
