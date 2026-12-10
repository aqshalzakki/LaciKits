// Pixel operations for the crop editor. A per-pixel loop instead of ctx.filter, which WebKit may ignore.
export type Adjust = { brightness: number; contrast: number; saturation: number; warmth: number; sepia: number };
export const neutral: Adjust = { brightness: 100, contrast: 100, saturation: 100, warmth: 0, sepia: 0 };

export function adjust(data: Uint8ClampedArray, a: Adjust) {
  const b = a.brightness / 100, c = a.contrast / 100, s = a.saturation / 100, p = a.sepia / 100, w = a.warmth * 0.4;
  for (let i = 0; i < data.length; i += 4) {
    let r = (data[i] * b - 128) * c + 128, g = (data[i + 1] * b - 128) * c + 128, bl = (data[i + 2] * b - 128) * c + 128;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    r = l + (r - l) * s + w; g = l + (g - l) * s; bl = l + (bl - l) * s - w;
    if (p) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * bl, sg = 0.349 * r + 0.686 * g + 0.168 * bl, sb = 0.272 * r + 0.534 * g + 0.131 * bl;
      r += (sr - r) * p; g += (sg - g) * p; bl += (sb - bl) * p;
    }
    // Uint8ClampedArray rounds and clamps to 0..255.
    data[i] = r; data[i + 1] = g; data[i + 2] = bl;
  }
}

// shortcut: a per-row trapezoid warp approximates a perspective homography; switch to a true homography if exact keystone correction is needed.
// vertical > 0 widens the top (fixes lines converging upward), < 0 the bottom; horizontal does the same for the left and right edges.
export function keystone(src: ImageData, vertical: number, horizontal: number) {
  const { width: w, height: h, data } = src;
  const out = new ImageData(w, h);
  const o = out.data;
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1 || 1);
    const insetY = vertical > 0 ? vertical * (1 - v) : -vertical * v;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1 || 1);
      const insetX = horizontal > 0 ? horizontal * (1 - u) : -horizontal * u;
      const sx = Math.min(w - 1, Math.max(0, Math.round(w / 2 + (x - w / 2) * (1 - insetY))));
      const sy = Math.min(h - 1, Math.max(0, Math.round(h / 2 + (y - h / 2) * (1 - insetX))));
      const si = (sy * w + sx) * 4, di = (y * w + x) * 4;
      o[di] = data[si]; o[di + 1] = data[si + 1]; o[di + 2] = data[si + 2]; o[di + 3] = data[si + 3];
    }
  }
  return out;
}

// Scale that keeps a w×h frame filled after rotating the image by `radians` around its center.
export const coverScale = (w: number, h: number, radians: number) => {
  const c = Math.abs(Math.cos(radians)), s = Math.abs(Math.sin(radians));
  return Math.max((w * c + h * s) / w, (w * s + h * c) / h);
};
