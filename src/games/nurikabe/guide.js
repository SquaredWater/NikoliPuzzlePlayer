import { binaryStep, cell, correction, plan, region } from '../guide.js';
import { buildModel } from './model.js';

const explanations = {
  joins: '想象把一格并入白岛，检查它是否会把两个数字连在一起，或使岛超过指定大小。',
  exits: '未完成的岛必须继续生长。排除会碰到另一座岛的方向，还剩几个出口？',
  pools: '找已有 3 格涂黑的 2×2 方块。第四格也涂黑会怎样？',
  wallExit: '所有墙要连通。看看这片黑格通往外面的最后一条路。',
  unreachable: '从各个数字出发，按岛的剩余格数估算最远能延伸到哪里。',
  wall: '保持所有黑格连通，找不能被白岛切断的通道和已经与墙隔开的格子。',
  counting: '所有数字之和就是白格总数。对比已经确定的黑格数和白格数。',
  shapesRule: '列出小岛所有可行的形状，找它们共有的格子，以及任何岛都不能覆盖的位置。',
  trial: '分别假设涂黑和留白，再按岛的大小扩展。检查墙是否断开、形成 2×2 黑块，或有岛无法满足数字。',
};

export default function guide(p, s) {
  const step = binaryStep(buildModel(p.width, p.height, p.clues), p, s, 'c');
  if (!step) return null;
  const { i, state, value, rule } = step;
  const target = cell(p, i);
  if (rule === 'correction') return correction(target, state, s.c[i] === 2 ? '白点' : '黑格');
  let focus = `看看${region(p, i)}的白岛和墙之间的边界。`;
  let reason = explanations[rule];
  if (rule === 'joins') {
    const neighbors = [i - p.width, i + p.width];
    if (i % p.width) neighbors.push(i - 1);
    if (i % p.width < p.width - 1) neighbors.push(i + 1);
    const one = neighbors.find((k) => p.clues[k] === 1);
    if (one !== undefined) {
      focus = `看看${cell(p, one).label}的数字 1。`;
      reason = '数字所在格已经占满这座岛。与它共边的格子还能留白吗？';
    } else if (neighbors.filter((k) => p.clues[k] > 0).length >= 2) {
      reason = '有两个数字共用一个相邻的空格。若让它留白，岛上会出现几个数字？';
    }
  }
  return plan(target, focus, reason, state, value ? '涂黑' : '打点留白', rule);
}
