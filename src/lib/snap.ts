// Sticky alignment while dragging, as in design canvases: edges and centres line up with the canvas and
// with other elements, and gaps between neighbours even out.
export type Box = { x: number; y: number; w: number; h: number };
export type Guide = { axis: 'x' | 'y'; at: number };
export type Gap = { axis: 'x' | 'y'; from: number; to: number; cross: number };

export function snap(box: Box, others: Box[], width: number, height: number, tolerance: number) {
  const guides: Guide[] = [], gaps: Gap[] = [], shift = { x: 0, y: 0 };
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'w' : 'h', cross = axis === 'x' ? 'y' : 'x', crossSize = axis === 'x' ? 'h' : 'w';
    const full = axis === 'x' ? width : height;
    const points = (b: Box) => [b[axis], b[axis] + b[size] / 2, b[axis] + b[size]];
    // Alignment: any of our start, middle or end against any of theirs, or the canvas's.
    const lines = [0, full / 2, full, ...others.flatMap(points)];
    let best: number | undefined;
    for (const line of lines) for (const mine of points(box)) {
      const delta = line - mine;
      if (Math.abs(delta) <= tolerance && (best === undefined || Math.abs(delta) < Math.abs(best))) best = delta;
    }
    // Equal spacing with neighbours that share our row (or column).
    const row = others.filter(o => o[cross] < box[cross] + box[crossSize] && o[cross] + o[crossSize] > box[cross]).sort((a, b) => a[axis] - b[axis]);
    type Spot = { at: number; pairs: [number, number][] };
    const spots: Spot[] = [];
    for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) {
      const a = row[i], b = row[j], between = b[axis] - (a[axis] + a[size]);
      if (between <= 0) continue;
      const half = (between - box[size]) / 2;
      // Centred between the two, or continuing their rhythm after or before them.
      if (half > 0) spots.push({ at: a[axis] + a[size] + half, pairs: [[a[axis] + a[size], a[axis] + a[size] + half], [b[axis] - half, b[axis]]] });
      spots.push({ at: b[axis] + b[size] + between, pairs: [[a[axis] + a[size], b[axis]], [b[axis] + b[size], b[axis] + b[size] + between]] });
      spots.push({ at: a[axis] - between - box[size], pairs: [[a[axis] - between, a[axis]], [a[axis] + a[size], b[axis]]] });
    }
    let spaced: Spot | undefined;
    for (const spot of spots) {
      const delta = spot.at - box[axis];
      if (Math.abs(delta) <= tolerance && (best === undefined || Math.abs(delta) < Math.abs(best))) { best = delta; spaced = spot }
    }
    if (best === undefined) continue;
    shift[axis] = Math.round(best);
    const moved = points(box).map(p => p + best!);
    for (const at of new Set(lines)) if (moved.some(p => Math.abs(p - at) < 0.75)) guides.push({ axis, at });
    if (spaced) for (const [from, to] of spaced.pairs) gaps.push({ axis, from, to, cross: box[cross] + box[crossSize] / 2 });
  }
  return { dx: shift.x, dy: shift.y, guides, gaps };
}

/** While resizing: pulls the dragged edge (the pointer) onto a line of the canvas or of another element. */
export function snapEdge(x: number, y: number, handle: string, others: Box[], width: number, height: number, tolerance: number) {
  const guides: Guide[] = [], at = { x, y };
  for (const axis of ['x', 'y'] as const) {
    if (!(axis === 'x' ? /[ew]/ : /[ns]/).test(handle)) continue;
    const size = axis === 'x' ? 'w' : 'h', full = axis === 'x' ? width : height;
    let best: number | undefined;
    for (const line of [0, full / 2, full, ...others.flatMap(o => [o[axis], o[axis] + o[size] / 2, o[axis] + o[size]])])
      if (Math.abs(line - at[axis]) <= tolerance && (best === undefined || Math.abs(line - at[axis]) < Math.abs(best - at[axis]))) best = line;
    if (best !== undefined) { at[axis] = best; guides.push({ axis, at: best }) }
  }
  return { ...at, guides };
}
