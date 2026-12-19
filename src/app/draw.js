// 各游戏 view 共用的绘制与坐标工具。坐标约定：p = { x, y }，单位为“格”，原点为盘面左上角。
// 使用 ES 模块的实时绑定切换纸面，数字、线条和提示也随主题更新。

const light = {
  dark: false, notes: '#666', subtle: '#ddd', wall: '#303136', lit: '#fff1a8', satisfied: '#cdeccd',
  paper: '#ffffff',
  ink: '#1a1b21',
  grid: '#c5c6d0',
  border: '#2f3037',
  accent: '#475d92',
  given: '#1a1b21',
  entry: '#3a5bbf',
  error: '#ba1a1a',
  errorFill: '#ffdad6',
  shade: '#33343a',
  mark: '#8a8b94',
  hint: '#2f6b2a',
  select: 'rgba(71, 93, 146, 0.16)',
  same: 'rgba(71, 93, 146, 0.07)',
  sameDigit: 'rgba(71, 93, 146, 0.16)',
  errorSoft: 'rgba(186, 26, 26, 0.14)',
  preview: 'rgba(71, 93, 146, 0.3)',
  errorPreview: 'rgba(186, 26, 26, 0.3)',
};

const dark = {
  dark: true, notes: '#c0c9dc', subtle: '#4b5263', wall: '#090c13', lit: '#675325', satisfied: '#29543d',
  paper: '#252936', ink: '#eef1fb', grid: '#51596c', border: '#a5afc5', accent: '#acc6ff',
  given: '#f5f6fd', entry: '#8eb6ff', error: '#ff9187', errorFill: '#6f323a', shade: '#080a10',
  mark: '#adb8cf', hint: '#8bdfae', select: 'rgba(149,185,255,.34)', same: 'rgba(149,185,255,.11)',
  sameDigit: 'rgba(149,185,255,.28)', errorSoft: 'rgba(255,98,92,.28)',
  preview: 'rgba(142,182,255,.4)', errorPreview: 'rgba(255,145,135,.35)',
};

export let COLORS = light;
export function setPaper(isDark) {
  COLORS = isDark ? dark : light;
}

/** 坐标所在的格子；clamp 为真时夹到盘面内，否则越界返回 null。 */
export function cellAt(p, width, height, clamp = false) {
  let c = Math.floor(p.x);
  let r = Math.floor(p.y);
  if (clamp) {
    c = Math.min(width - 1, Math.max(0, c));
    r = Math.min(height - 1, Math.max(0, r));
  } else if (r < 0 || c < 0 || r >= height || c >= width) {
    return null;
  }
  return { r, c };
}

/**
 * 最近的格线边：在 width×height 格的网格上，
 *   { dir: 'h', r, c } 为第 r 条横线上第 c 段（r: 0..height, c: 0..width-1）
 *   { dir: 'v', r, c } 为第 c 条竖线上第 r 段（r: 0..height-1, c: 0..width）
 * 离边太远（超过 tolerance 格）返回 null。
 * 珍珠等“连格子中心”的游戏可传入 { x: x - 0.5, y: y - 0.5 } 与 (width-1)×(height-1)。
 */
export function nearestGridEdge(p, width, height, tolerance = 0.35) {
  const hr = Math.round(p.y);
  const hc = Math.floor(p.x);
  const hd = Math.abs(p.y - hr);
  const vc = Math.round(p.x);
  const vr = Math.floor(p.y);
  const vd = Math.abs(p.x - vc);
  const hOk = hr >= 0 && hr <= height && hc >= 0 && hc < width && hd <= tolerance;
  const vOk = vc >= 0 && vc <= width && vr >= 0 && vr < height && vd <= tolerance;
  if (hOk && (!vOk || hd <= vd)) return { dir: 'h', r: hr, c: hc };
  if (vOk) return { dir: 'v', r: vr, c: vc };
  return null;
}

export function drawGrid(ctx, width, height, u, { color = COLORS.grid, dash = null } = {}) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  for (let c = 0; c <= width; c++) {
    ctx.moveTo(c * u + 0.5, 0);
    ctx.lineTo(c * u + 0.5, height * u);
  }
  for (let r = 0; r <= height; r++) {
    ctx.moveTo(0, r * u + 0.5);
    ctx.lineTo(width * u, r * u + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawOuterBorder(ctx, width, height, u, color = COLORS.border) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(-1, -1, width * u + 2, height * u + 2);
}

/** 在 (cx, cy) 居中绘制文字；size 为字号像素。 */
export function drawText(ctx, text, cx, cy, size, color = COLORS.ink, bold = true) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${bold ? 'bold ' : ''}${Math.round(size)}px system-ui, sans-serif`;
  ctx.fillText(String(text), cx, cy + size * 0.05);
}

export function drawCross(ctx, cx, cy, half, color = COLORS.mark, width = 1.5) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(cx - half, cy - half);
  ctx.lineTo(cx + half, cy + half);
  ctx.moveTo(cx + half, cy - half);
  ctx.lineTo(cx - half, cy + half);
  ctx.stroke();
}

export function drawDot(ctx, cx, cy, radius, color = COLORS.mark) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCircle(ctx, cx, cy, radius, { fill = null, stroke = COLORS.ink, width = 1.5 } = {}) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** 在格子 (r, c) 周围画一个闪烁用的红框。 */
export function strokeCell(ctx, r, c, u, color = COLORS.error, width = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.strokeRect(c * u + width / 2, r * u + width / 2, u - width, u - width);
}

/** 只做定位，不提前画出答案。线段描空心轮廓，数方只框数字所在格。 */
export function drawGuide(ctx, target, unit) {
  const { x, y, w, h, line } = target;
  const pad = line ? unit * 0.14 : -Math.min(2, unit * 0.08);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x * unit - pad, y * unit - pad, w * unit + 2 * pad, h * unit + 2 * pad, Math.max(2, unit * 0.1));
  ctx.fillStyle = 'rgba(255, 178, 38, .18)';
  ctx.fill();
  ctx.strokeStyle = COLORS.paper;
  ctx.lineWidth = Math.max(3, unit * 0.12);
  ctx.stroke();
  ctx.strokeStyle = COLORS.dark ? '#ffcf68' : '#b95700';
  ctx.lineWidth = Math.max(1.8, unit * 0.075);
  ctx.stroke();
  ctx.restore();
}
