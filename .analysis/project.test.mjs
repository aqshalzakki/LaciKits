import assert from 'node:assert/strict'
import { parseProject, projectText } from '../src/lib/project.ts'
const snap = { layers: [{ id: 1, kind: 'text', x1: 1, y1: 2, x2: 1, y2: 2, color: '#000000', size: 20, text: 'Hi', evil: 'x' }], quarter: 1, flipX: false, flipY: true, straighten: 0,
  tone: { brightness: 100, contrast: 100, saturation: 100, warmth: 0, sepia: 0 }, pv: 0, ph: 0, rect: { x: 0, y: 0, width: 10, height: 10 }, aspect: 0, frame: [0, '#ffffff', 0] }
const good = projectText('a.png', 'data:image/png;base64,AAAA', snap)
const read = parseProject(good)
assert.equal(read.snap.layers[0].text, 'Hi'); assert.equal(read.snap.layers[0].evil, undefined)
const bad = change => { const o = JSON.parse(good); change(o); assert.throws(() => parseProject(JSON.stringify(o)), /Not a LaciKit project/) }
bad(o => o.app = 'other'); bad(o => o.picture = 'https://example.com/a.png'); bad(o => o.snap.quarter = 7); bad(o => o.snap.layers[0].kind = 'script')
bad(o => o.snap.layers[0].color = 'url(x)'); bad(o => o.snap.rect.width = '10'); bad(o => delete o.snap.tone)
assert.throws(() => parseProject('not json'), /Not a LaciKit project/)
console.log('project file OK')
