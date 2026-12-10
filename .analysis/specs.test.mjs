// Runs every declarative tool's sample through its run() in Node and checks the expected output.
// Usage: node .analysis/specs.test.mjs   (Node 24 strips the TypeScript types)
import { readdirSync } from 'node:fs'
const dir = new URL('../src/lib/specs/', import.meta.url)
const t = (id, en) => en
let pass = 0, fail = 0, untested = []
for (const file of readdirSync(dir).filter(f => f.endsWith('.ts') && !['types.ts', 'md.ts'].includes(f) && !f.startsWith('_'))) {
  const specs = (await import(new URL(file, dir))).default
  for (const [slug, spec] of Object.entries(specs)) {
    if (!spec.sample) { untested.push(slug); continue }
    if (spec.browser) { untested.push(slug + ' (browser)'); continue }
    const values = Object.fromEntries(spec.fields.map(f => [f.id, f.value ?? (f.kind === 'check' ? false : f.kind === 'number' || f.kind === 'range' ? 0 : f.options?.[0]?.[0] ?? '')]))
    try {
      let r = await spec.run({ ...values, ...spec.sample }, t)
      if (typeof r === 'string') r = { text: r }
      const text = [r.text, r.rows?.map(([k, v]) => (Array.isArray(k) ? k[1] : k) + ': ' + v).join('\n'), r.table && [r.table.head, ...r.table.rows].map(x => x.join('\t')).join('\n'), r.css, r.svg, r.html].filter(x => x != null).join('\n')
      const ok = spec.expect instanceof RegExp ? spec.expect.test(text) : text.includes(spec.expect ?? '')
      if (ok && text) pass++; else { fail++; console.log('FAIL', file, slug, '\n  expected', JSON.stringify(spec.expect), '\n  got', JSON.stringify(text.slice(0, 300))) }
    } catch (e) { fail++; console.log('ERROR', file, slug, e.message) }
  }
}
console.log(`${pass} passed, ${fail} failed, untested: ${untested.join(', ') || 'none'}`)
if (fail) process.exit(1)
