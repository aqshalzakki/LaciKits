// node .analysis/snap.test.mjs
import assert from 'node:assert/strict';
import { snap } from '../src/lib/snap.ts';
const W = 1000, H = 600;
let r = snap({ x: 446, y: 100, w: 100, h: 40 }, [], W, H, 8);
assert.equal(r.dx, 4); assert.deepEqual(r.guides, [{ axis: 'x', at: 500 }]);          // canvas centre
r = snap({ x: 123, y: 305, w: 200, h: 40 }, [{ x: 120, y: 100, w: 80, h: 40 }], W, H, 8);
assert.equal(r.dx, -3); assert(r.guides.some(g => g.axis === 'x' && g.at === 120));   // left edges
r = snap({ x: 50, y: 50, w: 30, h: 30 }, [], W, H, 8);
assert.deepEqual([r.dx, r.dy, r.guides.length], [0, 0, 0]);                            // nothing near
const row = [{ x: 100, y: 200, w: 100, h: 50 }, { x: 500, y: 200, w: 100, h: 50 }];
r = snap({ x: 303, y: 205, w: 100, h: 40 }, row, W, H, 8);
assert.equal(r.dx, -3); assert.deepEqual(r.gaps.filter(g => g.axis === 'x').map(g => g.to - g.from), [100, 100]); // centred between
r = snap({ x: 897, y: 205, w: 60, h: 40 }, [{ x: 600, y: 200, w: 100, h: 50 }, { x: 750, y: 200, w: 100, h: 50 }], W, H, 8);
assert.equal(r.dx, 3); assert.deepEqual(r.gaps.filter(g => g.axis === 'x').map(g => g.to - g.from), [50, 50]);     // same rhythm
console.log('snap ok');

{
  const { snapEdge } = await import('../src/lib/snap.ts')
  const hit = snapEdge(497, 303, 'se', [{ x: 600, y: 300, w: 100, h: 50 }], 1000, 800, 7)
  console.assert(hit.x === 500 && hit.y === 300 && hit.guides.length === 2, 'edge snaps to centre and neighbour', hit)
  const side = snapEdge(497, 303, 'e', [], 1000, 800, 7)
  console.assert(side.x === 500 && side.y === 303, 'only the dragged axis moves', side)
  if (hit.x !== 500 || side.y !== 303) process.exit(1)
}
