import { cell, correction, plan } from '../guide.js';
import { nextRectangle } from './solver.js';
import rules, { placeRect, removeRectAt } from './index.js';

const reasons = {
  single: '把面积拆成宽和高，排除越界、重叠或含有其他数字的放法，只剩一种。',
  coverage: '某个空格只有一种矩形能覆盖。先从边角检查，找出非它莫属的格子。',
  intersection: '有些格子在另一个数字的所有可能矩形中都会出现，不能重复占用。',
  owner: '有些空格无论怎样分都归同一个数字。去掉不能覆盖这些格子的放法。',
  trial: '逐个假设矩形的位置，排除会留下无法覆盖的空格或让其他数字无处可放的选择。',
};

export default function guide(p, s) {
  const bad = rules.findWrong(p, s)[0];
  if (bad !== undefined) {
    const { r, c, w, h } = s.rects[bad];
    return correction({ ...cell(p, r * p.width + c), w, h }, removeRectAt(s, r, c), '矩形');
  }
  const step = nextRectangle(p, s.rects);
  if (!step) return null;
  const { i, rule, rect } = step;
  const { r, c, value } = p.clues[i];
  return plan(cell(p, r * p.width + c), `看看第 ${r + 1} 行的数字 ${value}，它的矩形有哪些可能？`,
    reasons[rule], placeRect(p, s, rect, true), `画出 ${rect.h}×${rect.w} 的矩形`, rule);
}
