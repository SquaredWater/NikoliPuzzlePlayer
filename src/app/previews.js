// 手绘的局部盘面，沿用游戏中的标记，不在首页运行生成器。
const grid = '<path d="M4 4H52V52H4Z M20 4V52M36 4V52M4 20H52M4 36H52" fill="none" stroke="currentColor" opacity=".38"/>';
const digits = (rows) => [...rows].map((v, i) => v === ' ' ? '' :
  `<text x="${12 + i % 3 * 16}" y="${16 + Math.floor(i / 3) * 16}">${v}</text>`).join('');
const path = (d) => `<path d="${d}" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" fill="none"/>`;
const dots = Array.from({ length: 16 }, (_, i) =>
  `<circle cx="${4 + i % 4 * 16}" cy="${4 + Math.floor(i / 4) * 16}" r="1.7"/>`).join('');
const drawings = {
  sudoku: grid + digits('5  179 4 ') + path('M4 4H52V52H4Z'),
  kakuro: grid + '<path d="M4 4H52V20H20V52H4Z"/><path d="M20 4L36 20M36 4L52 20M4 20L20 36M4 36L20 52" stroke="var(--surface)"/><g fill="var(--surface)" font-size="8"><text x="25" y="18">6</text><text x="41" y="18">4</text><text x="15" y="27">3</text><text x="15" y="43">7</text></g>' + digits('    2   3'),
  shikaku: grid + '<path d="M4 4H36V36H4Z" opacity=".26"/>' + path('M4 4H52V52H4Z M36 4V52M4 36H36') + digits('4    3 2 '),
  slitherlink: dots + path('M4 36V4H36V20H52V52H20V36Z') + digits('2   02 2 '),
  masyu: grid + path('M12 12H44V44H12Z') + '<circle cx="12" cy="12" r="5.5"/><circle cx="44" cy="28" r="5.5" fill="white" stroke="currentColor" stroke-width="2"/>',
  nurikabe: grid + '<path d="M4 20H20V4H36V36H52V52H20V36H4Z"/>' + digits('1    21  '),
  akari: '<path d="M20 4H36V52H20ZM4 20H52V36H4Z" fill="#f8cb46" opacity=".52"/>' + grid + '<path d="M4 4H20V20H4ZM36 36H52V52H36Z"/><circle cx="28" cy="28" r="6" stroke="currentColor" stroke-width="1.6" fill="#ffd34b"/>',
  hashi: path('M12 10H44M12 15H44M12 12V44H44V12') + '<g stroke="currentColor" fill="var(--surface-container-low)" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="44" cy="12" r="8"/><circle cx="12" cy="44" r="8"/><circle cx="44" cy="44" r="8"/></g>' + digits('3 3   2 2'),
  hitori: grid + digits('223332231') + '<path d="M4 4H20V20H4ZM20 20H36V36H20Z"/><g fill="var(--surface)"><text x="12" y="16">2</text><text x="28" y="32">3</text></g><circle cx="44" cy="28" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/>',
};

export function preview(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 56 56');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = drawings[id]; // 仅上面的静态图形，无用户输入
  return svg;
}
