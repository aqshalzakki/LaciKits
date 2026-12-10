// Catalog sanity: unique slugs, every spec tool has a spec, every spec has a tool.
import { readFileSync, readdirSync } from 'node:fs'
const src = readFileSync(new URL('../src/lib/catalog.ts', import.meta.url), 'utf8')
const slugs = [...src.matchAll(/slug: '([a-z0-9-]+)'|(?:preset|more|Spec|spec\('\w+'\))\('([a-z0-9-]+)'/g)].map(m => m[1] ?? m[2])
const dupes = slugs.filter((s, i) => slugs.indexOf(s) !== i)
const specUse = [...src.matchAll(/spec\('(\w+)'\)\('([a-z0-9-]+)'|textSpec\('([a-z0-9-]+)'/g)].map(m => [m[1] ?? 'text', m[2] ?? m[3]])
const dir = new URL('../src/lib/specs/', import.meta.url)
const have = {}
for (const f of readdirSync(dir).filter(f => f.endsWith('.ts') && !['types.ts', 'md.ts'].includes(f) && !f.startsWith('_'))) have[f.slice(0, -3)] = Object.keys((await import(new URL(f, dir))).default)
const missing = specUse.filter(([m, s]) => !have[m]?.includes(s))
const orphan = Object.entries(have).flatMap(([m, list]) => list.filter(s => !specUse.some(([mm, ss]) => mm === m && ss === s)).map(s => m + '/' + s))
console.log(`${slugs.length} tools, ${specUse.length} spec tools`)
if (dupes.length) console.log('DUPLICATE', dupes)
if (missing.length) console.log('NO SPEC', missing)
if (orphan.length) console.log('UNREGISTERED SPEC', orphan)
if (dupes.length || missing.length || orphan.length) process.exit(1)
