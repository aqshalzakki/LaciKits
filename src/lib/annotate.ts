// Annotation layers drawn in working-image pixels. The same code renders the preview and the export.
export type Kind = 'text' | 'rect' | 'ellipse' | 'arrow' | 'line' | 'brush' | 'erase' | 'image';
export type Layer = {
  id: number; kind: Kind; x1: number; y1: number; x2: number; y2: number;
  points?: number[]; color: string; size: number; fill?: boolean; text?: string; image?: ImageBitmap; hidden?: boolean;
  /** Rotation in radians around the center of `bounds`. */
  angle?: number;
};
export const font = (size: number) => `600 ${size}px "DM Sans Variable", system-ui, sans-serif`;

function path(ctx: CanvasRenderingContext2D, points: number[]) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  if (points.length === 2) ctx.lineTo(points[0] + 0.1, points[1]);
  ctx.stroke();
}

export function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer) {
  if (layer.hidden) return;
  const { x1, y1, x2, y2, color, size } = layer;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = size;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (layer.angle) {
    const b = bounds(layer), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.translate(cx, cy); ctx.rotate(layer.angle); ctx.translate(-cx, -cy);
  }
  // Erasing only removes annotation paint, because layers have their own canvas.
  if (layer.kind === 'erase') ctx.globalCompositeOperation = 'destination-out';
  const x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
  switch (layer.kind) {
    case 'rect':
      if (layer.fill) ctx.fillRect(x, y, w, h); else ctx.strokeRect(x, y, w, h);
      break;
    case 'ellipse':
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      if (layer.fill) ctx.fill(); else ctx.stroke();
      break;
    case 'line': case 'arrow': {
      path(ctx, [x1, y1, x2, y2]);
      if (layer.kind === 'arrow') {
        const angle = Math.atan2(y2 - y1, x2 - x1), head = Math.max(12, size * 4);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle - 0.45), y2 - head * Math.sin(angle - 0.45));
        ctx.lineTo(x2 - head * Math.cos(angle + 0.45), y2 - head * Math.sin(angle + 0.45));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'brush': case 'erase':
      if (layer.points?.length) path(ctx, layer.points);
      break;
    case 'text':
      ctx.font = font(size);
      ctx.textBaseline = 'top';
      (layer.text ?? '').split('\n').forEach((line, i) => ctx.fillText(line, x1, y1 + i * size * 1.2));
      break;
    case 'image':
      if (layer.image) ctx.drawImage(layer.image, x, y, w, h);
      break;
  }
  ctx.restore();
}

export function drawLayers(ctx: CanvasRenderingContext2D, layers: Layer[]) {
  for (const layer of layers) drawLayer(ctx, layer);
}

let measure: CanvasRenderingContext2D | undefined;
// Box used for picking and moving a layer; eraser strokes are not selectable.
export function bounds(layer: Layer) {
  if (layer.kind === 'text') {
    measure ??= document.createElement('canvas').getContext('2d')!;
    measure.font = font(layer.size);
    const lines = (layer.text ?? '').split('\n');
    const width = Math.max(...lines.map(line => measure!.measureText(line).width));
    return { x: layer.x1, y: layer.y1, w: width, h: lines.length * layer.size * 1.2 };
  }
  const xs = layer.points ? layer.points.filter((_, i) => i % 2 === 0) : [layer.x1, layer.x2];
  const ys = layer.points ? layer.points.filter((_, i) => i % 2 === 1) : [layer.y1, layer.y2];
  const pad = layer.kind === 'image' || layer.fill ? 0 : layer.size / 2;
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

// Rotates a point around (cx, cy).
export function turn(x: number, y: number, cx: number, cy: number, angle: number): [number, number] {
  if (!angle) return [x, y];
  const c = Math.cos(angle), s = Math.sin(angle), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

export type Box = { x: number; y: number; w: number; h: number };
// Maps a layer from one unrotated box to another; text scales its font with the height.
export function scaled(layer: Layer, from: Box, to: Box): Layer {
  const sx = to.w / Math.max(1e-6, from.w), sy = to.h / Math.max(1e-6, from.h);
  const fx = (v: number) => Math.round(to.x + (v - from.x) * sx), fy = (v: number) => Math.round(to.y + (v - from.y) * sy);
  if (layer.kind === 'text') return { ...layer, x1: fx(layer.x1), y1: fy(layer.y1), x2: fx(layer.x1), y2: fy(layer.y1), size: Math.max(4, Math.round(layer.size * sy)) };
  return { ...layer, x1: fx(layer.x1), y1: fy(layer.y1), x2: fx(layer.x2), y2: fy(layer.y2), points: layer.points?.map((v, i) => i % 2 ? fy(v) : fx(v)) };
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
// Resizes by dragging a handle to world point (px, py); the opposite side stays put even when the layer is rotated.
export function resized(layer: Layer, handle: Handle, px: number, py: number, keepRatio: boolean): Layer {
  const b = bounds(layer), cx = b.x + b.w / 2, cy = b.y + b.h / 2, a = layer.angle ?? 0;
  const [qx, qy] = turn(px, py, cx, cy, -a);
  const west = handle.includes('w'), east = handle.includes('e'), north = handle.includes('n'), south = handle.includes('s');
  const ax = west ? b.x + b.w : b.x, ay = north ? b.y + b.h : b.y;
  let w = east || west ? Math.max(4, west ? ax - qx : qx - ax) : b.w;
  let h = north || south ? Math.max(4, north ? ay - qy : qy - ay) : b.h;
  if (keepRatio && (east || west) && (north || south)) { const k = Math.max(w / b.w, h / b.h); w = b.w * k; h = b.h * k }
  const box = { x: west ? ax - w : east ? ax : b.x + (b.w - w) / 2, y: north ? ay - h : south ? ay : b.y + (b.h - h) / 2, w, h };
  const next = scaled(layer, b, box);
  // The new box rotates around its own center, so shift it to where that center lands under the old rotation.
  const lx = box.x + w / 2, ly = box.y + h / 2, [wx, wy] = turn(lx, ly, cx, cy, a);
  return moved(next, Math.round(wx - lx), Math.round(wy - ly));
}

export function hit(layers: Layer[], px: number, py: number, slack: number) {
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (layer.hidden || layer.kind === 'erase') continue;
    const b = bounds(layer);
    const [qx, qy] = turn(px, py, b.x + b.w / 2, b.y + b.h / 2, -(layer.angle ?? 0));
    if (qx >= b.x - slack && qx <= b.x + b.w + slack && qy >= b.y - slack && qy <= b.y + b.h + slack) return layer;
  }
}

export function moved(layer: Layer, dx: number, dy: number): Layer {
  return { ...layer, x1: layer.x1 + dx, y1: layer.y1 + dy, x2: layer.x2 + dx, y2: layer.y2 + dy,
    points: layer.points?.map((v, i) => v + (i % 2 ? dy : dx)) };
}

// Follows a screen-level quarter turn or mirror of a w×h image. Text and image layers keep their size and move by their center.
export function transformLayers(layers: Layer[], op: 'cw' | 'ccw' | 'flipX' | 'flipY', w: number, h: number): Layer[] {
  const map = (x: number, y: number) => op === 'cw' ? [h - y, x] : op === 'ccw' ? [y, w - x] : op === 'flipX' ? [w - x, y] : [x, h - y];
  return layers.map(layer => {
    const flip = op === 'flipX' || op === 'flipY';
    const angle = layer.angle ? (flip ? -layer.angle : layer.angle) : undefined;
    if (layer.kind === 'text' || layer.kind === 'image') {
      const b = bounds(layer);
      const [cx, cy] = map(b.x + b.w / 2, b.y + b.h / 2);
      const turned = flip ? angle : (angle ?? 0) + (op === 'cw' ? Math.PI / 2 : -Math.PI / 2);
      return { ...moved(layer, Math.round(cx - b.x - b.w / 2), Math.round(cy - b.y - b.h / 2)), angle: turned };
    }
    const [x1, y1] = map(layer.x1, layer.y1), [x2, y2] = map(layer.x2, layer.y2);
    const points = layer.points?.flatMap((_, i, all) => i % 2 ? [] : map(all[i], all[i + 1]));
    return { ...layer, x1, y1, x2, y2, points, angle };
  });
}
