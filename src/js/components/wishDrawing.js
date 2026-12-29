/**
 * 위시트리 포스트잇의 그림 — 선 데이터를 그리고(paint), 그리기 칸을 만든다(createPad).
 *
 * 그림은 이미지가 아니라 선의 목록으로 주고받는다: [[색, 굵기, [x, y, dx, dy, ...]], ...]
 * - 색은 '#rrggbb', 빈 문자열이면 지우개. 첫 점은 자리, 그다음부터는 앞 점에서 옮긴 거리다.
 * - 좌표는 WIDTH x HEIGHT 칸 안의 정수. 한도는 worker/wishApi.js 와 같아야 한다.
 */
(function (global) {
  'use strict';

  const WIDTH = 1000, HEIGHT = 860;
  const LENGTH_MAX = 12000; // JSON 글자 수
  const STROKES_MAX = 400;
  const PEN_MIN = 4, PEN_MAX = 90;
  const STEP = 7;   // 이보다 가까운 점은 버린다
  const SLACK = 1.6; // 선을 다 그은 뒤, 빼도 모양이 이만큼도 안 바뀌는 점은 뺀다

  // 지우개가 종이까지 지우지 않도록 따로 그린 뒤 한 번에 얹는다.
  let layer = null;

  function drawStroke(ctx, stroke) {
    const [color, width, points] = stroke;
    ctx.globalCompositeOperation = color ? 'source-over' : 'destination-out';
    ctx.strokeStyle = color || '#000000';
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    let x = points[0], y = points[1];
    ctx.beginPath();
    ctx.moveTo(x, y);
    if (points.length === 2) ctx.lineTo(x + 0.01, y); // 점 하나
    for (let i = 2; i < points.length; i += 2) {
      const nx = x + points[i], ny = y + points[i + 1];
      // 점과 점의 가운데를 지나는 곡선으로 이어 각지지 않게 한다.
      if (i + 2 < points.length) ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      else { ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); ctx.lineTo(nx, ny); }
      x = nx;
      y = ny;
    }
    ctx.stroke();
  }

  // 거의 곧은 구간의 가운데 점들을 뺀다(Ramer-Douglas-Peucker). points 는 앞 점에서 옮긴 거리 목록.
  function simplify(points) {
    const at = [];
    let x = 0, y = 0;
    for (let i = 0; i < points.length; i += 2) at.push([x += points[i], y += points[i + 1]]);
    const keep = new Set([0, at.length - 1]);
    const spans = [[0, at.length - 1]];
    while (spans.length) {
      const [from, to] = spans.pop();
      const [ax, ay] = at[from], dx = at[to][0] - ax, dy = at[to][1] - ay;
      const length = dx * dx + dy * dy;
      let far = SLACK, pick = -1;
      for (let i = from + 1; i < to; i++) {
        const px = at[i][0] - ax, py = at[i][1] - ay;
        const u = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0;
        const gap = Math.hypot(px - u * dx, py - u * dy);
        if (gap > far) { far = gap; pick = i; }
      }
      if (pick > 0) { keep.add(pick); spans.push([from, pick], [pick, to]); }
    }
    const out = [];
    x = y = 0;
    at.forEach((p, i) => {
      if (!keep.has(i)) return;
      out.push(p[0] - x, p[1] - y);
      [x, y] = p;
    });
    return out;
  }

  // drawing 을 ctx 의 (x, y) 자리에 너비 width 로 그린다. 높이는 비율을 따른다.
  function paint(ctx, drawing, x, y, width) {
    if (!layer) layer = document.createElement('canvas');
    const height = width * HEIGHT / WIDTH;
    layer.width = Math.ceil(width);
    layer.height = Math.ceil(height);
    const ink = layer.getContext('2d');
    ink.scale(layer.width / WIDTH, layer.height / HEIGHT);
    drawing.forEach(stroke => drawStroke(ink, stroke));
    ctx.drawImage(layer, x, y, width, height);
  }

  // 목록과 읽기 창에 넣을 그림
  function createImage(drawing, label, pixels) {
    const canvas = document.createElement('canvas');
    canvas.className = 'wt-drawing';
    canvas.width = pixels;
    canvas.height = Math.round(pixels * HEIGHT / WIDTH);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    paint(canvas.getContext('2d'), drawing, 0, 0, pixels);
    return canvas;
  }

  // canvas 를 그리기 칸으로 만든다. onChange() 는 그림이 바뀔 때, onFull() 은 한도에 닿았을 때.
  function createPad(canvas, { onChange, onFull }) {
    // 다 그은 선은 base 에 모아 두고, 긋는 중에는 그 위에 지금 선만 다시 그린다.
    const base = document.createElement('canvas');
    canvas.width = base.width = WIDTH;
    canvas.height = base.height = HEIGHT;
    const ctx = canvas.getContext('2d'), baseCtx = base.getContext('2d');
    let strokes = [], history = [];
    let color = '#33291f', width = 14, erasing = false;
    let live = null, pointer = null, lastX = 0, lastY = 0, used = 0, frame = 0;

    function repaint() {
      frame = 0;
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(base, 0, 0);
      if (live) drawStroke(ctx, live);
    }
    function repaintAll() {
      baseCtx.globalCompositeOperation = 'source-over';
      baseCtx.clearRect(0, 0, WIDTH, HEIGHT);
      strokes.forEach(stroke => drawStroke(baseCtx, stroke));
      repaint();
    }
    // 지우개로 전부 지운 그림도 빈 그림이다. 작게 줄여서 남은 색이 있는지 본다.
    function isBlank() {
      const small = document.createElement('canvas');
      small.width = WIDTH / 10;
      small.height = HEIGHT / 10;
      const look = small.getContext('2d', { willReadFrequently: true });
      look.drawImage(base, 0, 0, small.width, small.height);
      return !look.getImageData(0, 0, small.width, small.height).data.some((v, i) => i % 4 === 3 && v > 8);
    }
    function commit(next) {
      history.push(strokes);
      strokes = next;
      repaintAll();
      onChange();
    }
    function place(e) {
      const rect = canvas.getBoundingClientRect();
      const fit = (v, max) => Math.min(max, Math.max(0, Math.round(v * max)));
      return [fit((e.clientX - rect.left) / rect.width, WIDTH), fit((e.clientY - rect.top) / rect.height, HEIGHT)];
    }
    function finish() {
      if (!live) return;
      const done = live;
      live = pointer = null;
      done[2] = simplify(done[2]);
      commit(strokes.concat([done]));
    }

    canvas.addEventListener('pointerdown', e => {
      if (live || e.button !== 0) return;
      e.preventDefault();
      used = JSON.stringify(strokes).length + 30;
      if (strokes.length >= STROKES_MAX || used > LENGTH_MAX) return onFull();
      [lastX, lastY] = place(e);
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      live = [erasing ? '' : color, width, [lastX, lastY]];
      repaint();
    });
    canvas.addEventListener('pointermove', e => {
      if (!live || e.pointerId !== pointer) return;
      const moves = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const move of moves.length ? moves : [e]) {
        const [x, y] = place(move);
        if (Math.hypot(x - lastX, y - lastY) < STEP) continue;
        used += String(x - lastX).length + String(y - lastY).length + 2;
        if (used > LENGTH_MAX) { finish(); onFull(); return; }
        live[2].push(x - lastX, y - lastY);
        lastX = x;
        lastY = y;
      }
      if (!frame) frame = requestAnimationFrame(repaint);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type =>
      canvas.addEventListener(type, e => { if (e.pointerId === pointer) finish(); }));

    return {
      setColor(value) { color = value.toLowerCase(); },
      setWidth(value) { width = Math.min(PEN_MAX, Math.max(PEN_MIN, Math.round(value))); },
      setErasing(on) { erasing = on; },
      undo() { if (history.length) { strokes = history.pop(); repaintAll(); onChange(); } },
      clear() { if (strokes.length) commit([]); },
      load(drawing) { strokes = drawing; history = []; repaintAll(); onChange(); },
      canUndo: () => history.length > 0,
      isEmpty: () => !strokes.some(stroke => stroke[0]),
      isBlank,
      value: () => strokes
    };
  }

  global.WishDrawing = { WIDTH, HEIGHT, LENGTH_MAX, STROKES_MAX, PEN_MIN, PEN_MAX, paint, createImage, createPad };
})(window);
