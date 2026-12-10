const presets = [[2, 3], [3, 4], [1, 1], [4, 3], [3, 2], [4, 5], [16, 9], [9, 16]];

// Smallest whole-pixel unit for the ratio, such as 96:95 for an image's own size.
function units(aspect: number) {
  const preset = presets.find(([w, h]) => w / h === aspect);
  if (preset) return preset;
  for (let h = 1; h <= 10000; h++) {
    const w = Math.round(aspect * h);
    if (w > 0 && Math.abs(w / h - aspect) < 1e-12) return [w, h];
  }
}

export function fitCrop(aspect: number, maxWidth: number, maxHeight: number, targetWidth = maxWidth) {
  const unit = units(aspect);
  const max = unit ? Math.floor(Math.min(maxWidth / unit[0], maxHeight / unit[1])) : 0;
  if (unit && max >= 1) {
    const [w, h] = unit;
    const scale = Math.min(max, Math.max(1, Math.round(targetWidth / w)));
    return { width: w * scale, height: h * scale };
  }
  // A very small image may not fit even one unit of the selected ratio.
  const width = Math.max(1, Math.floor(Math.min(maxWidth, maxHeight * aspect, targetWidth)));
  return { width, height: Math.max(1, Math.min(maxHeight, Math.round(width / aspect))) };
}
