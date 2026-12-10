// shortcut: no ZIP64, so archives must stay under 4 GiB and 65,535 entries; add ZIP64 if batches grow.
const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of data) c = table[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Flattens paths (or, with keepPaths, cleans each folder name) and renames duplicates (a.png, a (2).png)
// so extracting never overwrites an entry or escapes the target folder.
export function entryNames(names: string[], keepPaths = false) {
  const used = new Set<string>();
  const part = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[.\s]+/, '');
  return names.map(raw => {
    const clean = (keepPaths ? raw.split(/[\\/]+/).map(part).filter(Boolean).join('/') : part(raw)) || 'file';
    const dot = clean.lastIndexOf('.'), hasExt = dot > clean.lastIndexOf('/') + 1;
    const base = hasExt ? clean.slice(0, dot) : clean, ext = hasExt ? clean.slice(dot) : '';
    let name = clean;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** deflate: compress entries with the browser's CompressionStream, keeping whichever is smaller. */
export async function zip(files: { name: string; data: Blob }[], deflate = false, keepPaths = false): Promise<Blob> {
  const now = new Date();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const names = entryNames(files.map(f => f.name), keepPaths);
  const parts: BlobPart[] = [], central: BlobPart[] = [];
  let offset = 0, centralSize = 0;
  for (const [index, file] of files.entries()) {
    const data = new Uint8Array(await file.data.arrayBuffer());
    const name = new TextEncoder().encode(names[index]);
    const crc = crc32(data);
    let body = data, method = 0;
    if (deflate && data.length > 64) {
      const packed = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
      if (packed.length < data.length) { body = packed; method = 8 }
    }
    const local = new DataView(new ArrayBuffer(30));
    const entry = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    // Shared fields: version needed, UTF-8 flag (bit 11), method, time, date, CRC, sizes, name length.
    for (const [view, start] of [[local, 4], [entry, 6]] as const) {
      view.setUint16(start, 20, true);
      view.setUint16(start + 2, 0x0800, true);
      view.setUint16(start + 4, method, true);
      view.setUint16(start + 6, time, true);
      view.setUint16(start + 8, date, true);
      view.setUint32(start + 10, crc, true);
      view.setUint32(start + 14, body.length, true);
      view.setUint32(start + 18, data.length, true);
      view.setUint16(start + 22, name.length, true);
    }
    entry.setUint32(42, offset, true);
    parts.push(local.buffer, name, body);
    central.push(entry.buffer, name);
    offset += 30 + name.length + body.length;
    centralSize += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}
