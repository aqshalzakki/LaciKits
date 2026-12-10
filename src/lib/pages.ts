// Parses "1-3, 5" into sorted unique zero-based page indices. Returns null when invalid or empty.
export function parsePages(spec: string, count: number): number[] | null {
  const pages = new Set<number>();
  for (const part of spec.split(',').map(s => s.trim()).filter(Boolean)) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!match) return null;
    const first = Number(match[1]), last = Number(match[2] ?? match[1]);
    if (first < 1 || last < first || last > count) return null;
    for (let page = first; page <= last; page++) pages.add(page - 1);
  }
  return pages.size ? [...pages].sort((a, b) => a - b) : null;
}

// Turns zero-based indices back into "1-3, 5".
export function compact(indices: number[]) {
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i] + 1}-${sorted[j] + 1}` : `${sorted[i] + 1}`);
    i = j;
  }
  return parts.join(', ');
}

export const pageList = (count: number, step = 1, from = 1) =>
  Array.from({ length: count }, (_, i) => i + 1).filter(n => n >= from && (n - from) % step === 0).join(', ');
