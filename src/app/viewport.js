// 将单指解题、移动模式和双指缩放分开。缩放时保持手势中心下的盘面位置不变。
export function boardViewport(canvas, wrap, handlers) {
  const points = new Map();
  let zoom = 1;
  let moving = false;
  let gesture = null;
  let start = null;
  let drawing = false;
  const minus = document.getElementById('zoom-out');
  const plus = document.getElementById('zoom-in');
  const fit = document.getElementById('zoom-fit');
  const pan = document.getElementById('pan');

  function sync() {
    if (zoom === 1) moving = false;
    minus.disabled = pan.disabled = zoom === 1;
    plus.disabled = zoom >= 4;
    fit.textContent = zoom === 1 ? '适应' : `${Math.round(zoom * 100)}%`;
    pan.setAttribute('aria-pressed', String(moving));
    wrap.classList.toggle('moving', moving);
  }

  function anchor(x, y) {
    const r = canvas.getBoundingClientRect();
    return { x: (x - r.left) / r.width, y: (y - r.top) / r.height };
  }

  function transform(scale, at, x, y) {
    const next = Math.min(4, Math.max(1, scale));
    if (next !== zoom) {
      zoom = next;
      sync();
      handlers.layout();
    }
    const r = canvas.getBoundingClientRect();
    wrap.scrollLeft += r.left + at.x * r.width - x;
    wrap.scrollTop += r.top + at.y * r.height - y;
  }

  function resize(scale) {
    const r = wrap.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    transform(scale, anchor(x, y), x, y);
  }
  minus.onclick = () => resize(zoom / 1.4);
  plus.onclick = () => resize(zoom * 1.4);
  fit.onclick = () => resize(1);
  pan.onclick = () => { moving = !moving; sync(); };
  sync();

  function fingers() {
    const [a, b = a] = points.values();
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
  }

  function cancel() {
    if (drawing) handlers.cancel();
    drawing = false;
    start = gesture = null;
    points.clear();
  }

  function begin() {
    drawing = true;
    handlers.down(start);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId, e);
    if (points.size > 2) return;
    if (points.size === 2 || moving) {
      if (drawing) handlers.cancel();
      drawing = false;
      const { x, y, distance } = fingers();
      gesture = { at: anchor(x, y), distance, zoom };
      start = null;
    } else {
      start = e;
      // 轻触在松开时提交；第二根手指落下前不放灯、不架桥。
      if (e.pointerType !== 'touch') begin();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, e);
    if (gesture) {
      const { x, y, distance } = fingers();
      if (gesture.distance && !distance) return;
      transform(gesture.distance ? gesture.zoom * distance / gesture.distance : zoom, gesture.at, x, y);
    } else if (start) {
      if (!drawing && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) >= 4) begin();
      if (drawing) handlers.move(e);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!points.delete(e.pointerId)) return;
    if (start && !gesture) {
      if (!drawing) begin();
      drawing = false;
      handlers.up(e);
    }
    if (!points.size) cancel();
  });
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', (e) => { if (points.has(e.pointerId)) cancel(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return {
    get zoom() { return zoom; },
    reset() {
      cancel();
      zoom = 1;
      wrap.scrollTo(0, 0);
      sync();
    },
    center(x, y) {
      const r = wrap.getBoundingClientRect();
      transform(zoom, { x, y }, r.left + r.width / 2, r.top + r.height / 2);
    },
  };
}
