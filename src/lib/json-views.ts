// Serializers for values parsed by json-bigint (null-prototype objects, BigNumber for long numbers).
export const isBig = (value: any) => !!value?._isBigNumber;
export const isObject = (value: any) => !!value && typeof value === 'object' && !Array.isArray(value) && !isBig(value);

// Strings that YAML would read as another type, or that contain syntax, are emitted as JSON strings,
// which are valid YAML double-quoted scalars.
function yamlScalar(value: any): string {
  if (value === null) return 'null';
  if (typeof value !== 'string') return String(value);
  const risky = value === '' || /^\s|\s$/.test(value) || /[\u0000-\u001f\u007f]/.test(value) ||
    /^(true|false|yes|no|on|off|y|n|null|~|\.inf|-\.inf|\.nan)$/i.test(value) ||
    /^[-+.]?\d/.test(value) || /^[-?:,[\]{}#&*!|>'"%@`]/.test(value) || /: |:$| #/.test(value);
  return risky ? JSON.stringify(value) : value;
}

function yamlNode(value: any, indent: string): string {
  if (Array.isArray(value)) {
    if (!value.length) return ' []';
    return '\n' + value.map(item => indent + '-' + yamlNode(item, indent + '  ')).join('\n');
  }
  if (isObject(value)) {
    const keys = Object.keys(value);
    if (!keys.length) return ' {}';
    return '\n' + keys.map(key => indent + yamlScalar(key) + ':' + yamlNode(value[key], indent + '  ')).join('\n');
  }
  return ' ' + yamlScalar(value);
}

export const toYaml = (value: any) => yamlNode(value, '').replace(/^[\n ]/, '') + '\n';

// One row per array item (or the single object), with the union of object keys as columns.
export function toCsv(value: any, stringify: (value: any) => string): string {
  const rows = Array.isArray(value) ? value : [value];
  const objects = rows.every(isObject);
  const columns = objects ? [...new Set(rows.flatMap(row => Object.keys(row)))] : ['value'];
  const cell = (v: any) => {
    const text = v === undefined || v === null ? '' : typeof v === 'string' ? v : isBig(v) ? v.toString() :
      typeof v === 'object' ? stringify(v) : String(v);
    return /[",\r\n]|^\s|\s$/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  const lines = rows.map(row => objects ? columns.map(c => cell(row[c])).join(',') : cell(row));
  return [columns.map(cell).join(','), ...lines].join('\r\n') + '\r\n';
}

// Document numbers shown next to the editor.
export function stats(value: any) {
  const unique = new Set<string>();
  let keys = 0, objects = 0, arrays = 0, values = 0, depth = 0;
  const walk = (v: any, d: number) => {
    depth = Math.max(depth, d);
    if (Array.isArray(v)) { arrays++; v.forEach(x => walk(x, d + 1)); }
    else if (isObject(v)) {
      objects++;
      for (const k of Object.keys(v)) { keys++; unique.add(k); walk(v[k], d + 1); }
    } else values++;
  };
  walk(value, 0);
  return { depth, keys, unique: unique.size, objects, arrays, values };
}

// First array of objects found breadth-first, flattened with dot notation for nested objects.
export function findTable(value: any, stringify: (value: any) => string) {
  const queue: [any, string][] = [[value, '$']];
  while (queue.length) {
    const [v, path] = queue.shift()!;
    if (Array.isArray(v) && v.length && v.every(isObject)) {
      const flat = (o: any, prefix = '', out: Record<string, string> = {}) => {
        for (const [k, x] of Object.entries<any>(o)) {
          if (isObject(x) && Object.keys(x).length) flat(x, prefix + k + '.', out);
          else out[prefix + k] = x === null ? 'null' : typeof x === 'string' ? x : isBig(x) ? x.toString() : typeof x === 'object' ? stringify(x) : String(x);
        }
        return out;
      };
      const rows = v.map(o => flat(o));
      return { path, rows, columns: [...new Set(rows.flatMap(r => Object.keys(r)))] };
    }
    if (Array.isArray(v)) v.forEach((x, i) => queue.push([x, path + '[' + i + ']']));
    else if (isObject(v)) for (const k of Object.keys(v)) queue.push([v[k], path + (/^[A-Za-z_$][\w$]*$/.test(k) ? '.' + k : '[' + JSON.stringify(k) + ']')]);
  }
  return null;
}

// JSON Schema (draft 2020-12) inferred from one sample: array items are merged, required = keys present in every item.
function infer(v: any): any {
  if (v === null) return { type: 'null' };
  if (isBig(v)) return { type: v.isInteger() ? 'integer' : 'number' };
  if (Array.isArray(v)) return v.length ? { type: 'array', items: merge(v.map(infer)) } : { type: 'array' };
  if (isObject(v)) {
    const keys = Object.keys(v);
    return { type: 'object', properties: Object.fromEntries(keys.map(k => [k, infer(v[k])])), required: keys };
  }
  if (typeof v === 'number') return { type: Number.isInteger(v) ? 'integer' : 'number' };
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v)) return { type: 'string', format: 'date-time' };
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { type: 'string', format: 'email' };
    if (/^https?:\/\/\S+$/.test(v)) return { type: 'string', format: 'uri' };
    return { type: 'string' };
  }
  return { type: typeof v };
}
function merge(list: any[]): any {
  const unique = [...new Map(list.map(s => [JSON.stringify(s), s])).values()];
  if (unique.length === 1) return unique[0];
  if (unique.every(s => s.type === 'object')) {
    const keys = [...new Set(unique.flatMap(s => Object.keys(s.properties)))];
    return { type: 'object',
      properties: Object.fromEntries(keys.map(k => [k, merge(unique.filter(s => k in s.properties).map(s => s.properties[k]))])),
      required: keys.filter(k => unique.every(s => s.required.includes(k))) };
  }
  if (unique.every(s => s.type === 'array')) {
    const items = unique.filter(s => s.items).map(s => s.items);
    return items.length ? { type: 'array', items: merge(items) } : { type: 'array' };
  }
  if (unique.every(s => ['integer', 'number'].includes(s.type) && !s.format)) return { type: 'number' };
  if (unique.every(s => typeof s.type === 'string' && !['object', 'array'].includes(s.type)))
    return { type: [...new Set(unique.map(s => s.type))] };
  return { anyOf: unique };
}
export const toSchema = (value: any) =>
  JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...infer(value) }, null, 2);
