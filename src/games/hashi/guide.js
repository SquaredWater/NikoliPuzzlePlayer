import { lowBit, nextDeduction } from '../../engine/logic.js';
import { change, correction, plan } from '../guide.js';
import { buildModel, linkName, structureOf } from './index.js';

const reasons = {
  sums: '分别算出两座岛其他方向最多能架的桥数。若仍不够，缺口就必须由这个方向补上。',
  isolation: '如果两岛之间架桥过多，是否会使一个小岛群提前用完全部桥数，无法再连向外面？',
  bridges: '试着去掉这条通道，看看是否会把整个岛群分割成互不相通的两部分。',
  trial: '依次假设桥数，排除会导致交叉、桥数不足或孤立岛群的选择。',
};

function target(p, i) {
  const { a, b } = p.links[i];
  const A = p.islands[a], B = p.islands[b];
  // 橙框只覆盖桥位，避开两端的岛和数字。
  const dx = B.c - A.c, dy = B.r - A.r;
  return { x: A.c + 0.5 + (dx ? 0.5 : 0), y: A.r + 0.5 + (dy ? 0.5 : 0),
    w: dx ? dx - 1 : 0, h: dy ? dy - 1 : 0, line: true, label: linkName(p, i) };
}

export default function guide(p, s) {
  const bad = s.b.findIndex((n, i) => n > p.solution[i]);
  if (bad >= 0) return correction(target(p, bad), change(s, 'b', bad, s.b[bad] - 1), '多架的桥');
  // 已有一座桥并不排除还能再架一座。只在下界提高时给出建议。
  const step = nextDeduction(buildModel(p), (D) => {
    s.b.forEach((n, i) => D.restrict(i, 7 << n));
  }, (D) => D.dom.findIndex((mask, i) => lowBit(mask) > s.b[i]));
  if (!step) return null;
  const { index: i, value, rule, trace } = step;
  const { a, b } = p.links[i];
  const { islandLinks } = structureOf(p);
  const constrained = [a, b].find((k) => p.islands[k].n > 2 * (islandLinks[k].length - 1) + s.b[i]);
  const island = p.islands[constrained ?? a];
  const focus = `看第 ${island.r + 1} 行数字为 ${island.n} 的岛，比较各方向的容量。`;
  let reason = reasons[rule];
  if (constrained !== undefined) {
    const others = islandLinks[constrained].length - 1;
    reason = others ? `其余 ${others} 个方向最多架 ${others * 2} 座桥。要凑够 ${island.n} 座，剩下的方向至少要架几座？`
      : `这座岛只有一个方向能连到其他岛。它需要的 ${island.n} 座桥能分开架吗？`;
  } else if (trace.includes('crossing') && rule === 'sums') {
    reason = '先排除被其他桥挡住的方向，再用岛上的数字减去其余方向的最大桥数。';
  }
  return plan(target(p, i), focus, reason, change(s, 'b', i, value), `增加到 ${value} 座桥`, rule);
}
