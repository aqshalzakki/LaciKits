// Self-check for json-views helpers: node --experimental-strip-types .analysis/json-views.test.mjs
import assert from 'node:assert/strict'
const m = await import('../src/lib/json-views.ts')
const doc = { a: 1, items: [{ id: 1, o: { x: 'y' } }, { id: 2.5, extra: null }] }
assert.deepEqual(m.stats(doc), { depth: 4, keys: 7, unique: 6, objects: 4, arrays: 1, values: 5 })
const table = m.findTable(doc, JSON.stringify)
assert.equal(table.path, '$.items')
assert.deepEqual(table.columns, ['id', 'o.x', 'extra'])
const schema = JSON.parse(m.toSchema(doc))
assert.deepEqual(schema.properties.items.items.required, ['id'])
assert.deepEqual(schema.properties.items.items.properties.id, { type: 'number' })
assert.equal(m.findTable([1, 2], JSON.stringify), null)
console.log('json-views ok')
