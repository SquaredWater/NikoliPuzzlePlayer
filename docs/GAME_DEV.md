# 新增谜题类型开发指南

每种谜题放在 `src/games/<id>/` 下，至少包含三个文件：

- `index.js`：规则模块，**与平台无关**（Node 与浏览器 Worker 都会加载，不能访问 DOM）
- `view.js`：浏览器端的绘制与输入
- `guide.js`：根据当前盘面推理下一步（不能访问 DOM）

游戏元数据（名称、规则说明、尺寸预设、题号前缀）登记在 `src/games/registry.js`。在 `src/app/previews.js` 补上首页的静态预览；有右键辅助操作的游戏还要在 `src/app/play.js` 的 `modes` 里提供触屏入口。
参考实现：`src/games/sudoku/`（使用通用推理引擎）。

## 1. 规则模块 `index.js`

```js
export function generate({ width, height, difficulty, seed }) → puzzle
export function solutionCount(puzzle, opts) → { count, aborted }   // 测试用：回溯计数
export default {
  id, generate,
  initialState(puzzle) → state            // 空白盘面
  isSolved(puzzle, state) → boolean
  findWrong(puzzle, state) → item[]        // 玩家已填内容中与答案矛盾的条目；只看“实际作答”，忽略辅助标记（×、点）
  hint(puzzle, state) → { state, message } | null   // 按推理顺序给出下一步正确内容；已完成时返回 null
  solvedState(puzzle) → state              // 答案状态（isSolved 必须为真）
  progress(puzzle, state) → string         // 可选，状态栏进度文字
}
```

约定：

- `puzzle` 必须是可 JSON 序列化的普通对象（不要用 TypedArray/Map），包含
  `game`、`width`、`height`、`difficulty`、`seed`、答案，以及建议的 `order`（提示顺序）和 `grade`（用 `gradeOf(result)` 生成）。
  题号 `code` 由外壳添加，生成器不用管。
- `state` 也必须是可 JSON 序列化的普通对象，且**不可变**：任何修改都返回新对象。
- 随机性只能来自 `createRng(seed)`（`src/engine/rng.js`），相同参数必须生成完全相同的题。
- `hint` 不能引入错误：返回的状态里 `findWrong` 必须为空（应同时修正它所涉及的错误条目）。
  反复调用 `hint` 必须能从空盘走到 `isSolved`。
- 由于题目唯一解，`isSolved` 可以直接与答案比较（忽略辅助标记）。

### 难度与唯一解

推荐使用通用推理引擎 `src/engine/logic.js`：把谜题建模为变量 + 候选位掩码，提供两级规则，
引擎自动提供第 3 级“试探”（假设一个取值，用 1~2 级规则推出矛盾则排除）。
逻辑求解成功即意味着答案唯一。

```js
const model = {
  size,                       // 变量个数
  domains() → Uint32Array,    // 初始候选（第 k 位 = 可取值 k）
  rules: [[一级规则...], [二级规则...]],  // rule(D) → 是否有变化；只做严格成立的推理；矛盾时 D.bad = true
  check(D)?,                  // 可选：部分赋值的全局矛盾检查，返回 false 表示矛盾
  validate(values) → boolean, // 完整赋值的最终校验（连通、单回路等全局规则必须在这里检查）
};
logicSolve(model, maxLevel) → { solved, level, steps, values, order, ... }
countSolutions(model, { limit, nodeLimit }) → { count, aborted, solution }
```

`D`（Domains）常用方法：`D.dom[v]`、`D.isFixed(v)`、`D.value(v)`、`D.set(v, val)`、`D.remove(v, val)`、`D.restrict(v, mask)`。

规则会被调用非常多次（试探时每个假设都要重新传播一遍），值得做增量优化，但要注意两点：

- 规则若要记住“哪些已经处理过”，状态必须放在 `D.aux`（一个 TypedArray，随 `D.clone()` 复制），
  **不能**放在模型闭包里——试探和计数会克隆出许多份 `D`，它们的进度各不相同。参见数独的 `nakedSingles`。
- 优化不能改变推理结果和规则生效的次数，否则同一个题号会生成不同的题。改完后请对比改动前后的题目是否完全一致。

难度约定（`src/engine/generate.js` 的 `DIFFICULTY_LEVELS`）：

| 难度 | 允许的最高推理等级 | 期望实际用到的等级 |
| --- | --- | --- |
| easy | 1 | 1 |
| medium | 2 | 2 |
| hard | 3（试探） | 3 |

生成器只需要实现这三档。第四档 `expert` 由 `generatePuzzle(rules, params)` 统一包装：
生成 `EXPERT_CANDIDATES` 道困难题，取 `gradeScore` 最高的一道（主要看 `grade.stall`——第一次不得不试探时还剩多少变量未定）。
页面和 Worker 都通过 `generatePuzzle` 出题；`puzzle.grade` 请用 `gradeOf(result)` 生成，这样会带上 `stall` 等信息。

小盘面上达不到 `minLevel` 时，`pickGraded` 会返回最接近的一道；`actualDifficulty(puzzle)` 据此报告实际难度，页面会标出来。

常用生成套路（见数独）：

1. 随机生成一个合法的完整答案；
2. 由答案得出全部线索；
3. 用 `minimizeClues` 按随机顺序删线索，删后仍能在 `maxLevel` 内逻辑解出才保留删除；
   线索不能删的谜题（如数墙、数桥），则改为“生成 → 逻辑求解 → 局部修补/重试”；
4. 用 `pickGraded` 多次尝试，挑选达到 `minLevel` 且推理最复杂的一道。

性能目标：最大预设尺寸单题平均 < 1 秒、最坏 < 3 秒；小尺寸应在几十毫秒级。

## 2. 视图模块 `view.js`

```js
export default {
  controls: ['操作说明...'],
  size(puzzle) → { cols, rows },       // 盘面占多少“格”（可含小数，用于留边）
  draw(ctx, { puzzle, state, unit, showErrors, wrong, ui, solved }),
  createInput(api) → { ui, down(p, ev), move?(p, ev), up?(p, ev), cancel?(), key?(ev) → boolean },
  pad?(puzzle, ui) → [{ label, key, icon?, active?, title? }],   // 可选：盘面下方的按钮，点击时以 key(ev) 方式传入；icon 为 src/app/ui.js 中的图标名
};
```

- `draw` 时画布原点已平移到盘面左上角，1 格 = `unit` 像素。`wrong` 是“检查”时要闪烁标红的 `findWrong` 结果（否则为 null）。
  `showErrors` 为真时，应把明显违反规则的地方标红（如数字重复、灯泡互照）。
- `p = { x, y }` 是以“格”为单位的坐标；`ev = { button(0 左 / 2 右), shiftKey, ctrlKey, pointerType }`。
  键盘：`ev = { key, code, shiftKey, fromPad }`，处理了返回 `true`。
- `api`：`puzzle()`、`state()`、`apply(newState, message?)`（提交新状态，返回是否变化）、`redraw()`、`message(text, kind?)`。
- 交互的临时状态（选中格、拖动中等）放在 `ui` 里，由 `draw` 读取。触屏手势可能从单指变成双指，尽量在 `up` 才提交，`cancel` 只清除预览。
- 共用工具：`src/app/draw.js`（网格、文字、圆、叉、最近格线边等；颜色请用其中的 `COLORS`，与界面主题一致）、`src/app/digits.js`（数字键、笔记）。
- 盘面的格子大小由 `src/app/play.js` 的 `layout()` 按屏幕决定（手机竖屏占满屏宽，横屏时按键移到盘面右侧），
  `draw` 和输入都只用“格”为单位，不要假设 `unit` 的具体数值；大盘面初始可能每格不足 16 像素，用户可以放大到 4 倍，点击判定要留足余量。

## 3. 渐进提示 `guide.js`

浏览器按需加载默认导出的 `guide(puzzle, state)`。返回 `null` 表示没有可用步骤，否则返回以下字段（可复用 `src/games/guide.js` 中的 `plan` 等辅助函数）：

- `focus`：第一步的观察方向；`reason`：第二步说明当前适用的推理依据，不直接代填。
- `target`：第三步的橙框位置 `{ x, y, w, h, label, line? }`，坐标以 `view.size()` 的格子为单位。线段设置 `line: true`，记得包含视图留白。数方只标数字，不提前画出矩形。
- `state`：第四步才交给 `Session.apply` 的新盘面；`message` 描述这一步做了什么。`rule` 为推理规则名，纠错时为 `correction`。

不要改动传入的盘面或依赖 `puzzle.order`。先检查作答和确定性标记，出错时只提出一处纠正。正常步骤用 `nextDeduction(model, seed, choose?)` 从当前约束传播，取得首次可操作的推理及其规则名。规则函数要保留名称，不要对发布文件做函数名混淆。独立求解器可参考数方的 `nextRectangle`。旧的 `rules.hint()` 是单步 API，不负责浏览器的四级交互。

## 4. 测试

- `node --test`：`test/games.test.js` 会自动对每个已实现的游戏检查：可复现、唯一解、答案判定、提示走完全程、撤销/重做等。
  只测一个游戏：PowerShell 下 `$env:GAME='sudoku'; node --test test/games.test.js`。
- `node --test test/guides.test.js` 检查提示预览不改盘、推理步骤可撤销且可走到完成。设置 `GUIDE_MATRIX=1` 可覆盖全部预设尺寸和四档难度（每组一颗固定种子）。
- `npm run test:browser` 检查浏览器实际交互（同样需先启动 8765 端口的服务）。
- `node scripts/bench.js <id> [数量]`：各尺寸/难度的生成耗时与难度分布。
- `node scripts/smoke.js <id>`：浏览器冒烟测试（需先 `node server.js 8765`），截图在系统临时目录下的 `nikoli-smoke/`；Chrome 不在默认位置时用环境变量 `CHROME` 指定路径。
