function tuple(value, size) {
  return Array.isArray(value) && value.length === size && value.every(Number.isSafeInteger);
}

// Sample at canvas pixel centers, even when the two textures have different densities.
function sampler(layers, id) {
  const layer = layers.get(id);
  if (!layer) throw new Error('Expected a decoded PNG part, got ' + JSON.stringify(id));
  const { bounds, png } = layer;
  const { x, y, w, h } = bounds ?? {};
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
    throw new Error('Invalid bounds for ' + id);
  }
  return (cx, cy) => {
    const u = Math.floor(((cx + 0.5 - x) / w) * png.width);
    const v = Math.floor(((cy + 0.5 - y) / h) * png.height);
    if (u < 0 || v < 0 || u >= png.width || v >= png.height) return 0;
    return png.data[(v * png.width + u) * 4 + 3];
  };
}

// AutoRig semantic_overlap reveal probe. Only count formerly solid pixels
// that become clear. Ignore the antialiased transition between those states.
export function probeReveals(rules, layers, canvasWidth, canvasHeight) {
  if (!Array.isArray(rules) || !rules.length) throw new Error('Expected a non-empty array of reveal rules');
  return rules.map((rule, index) => {
    const { top, backing, region, offsets } = rule ?? {};
    const fail = (reason) => { throw new Error('Reveal rule ' + (index + 1) + ': ' + reason); };
    if (top === backing) fail('top and backing must be distinct');
    const foreground = sampler(layers, top);
    const base = sampler(layers, backing);
    if (!tuple(region, 4)) fail('region must be [left, top, right, bottom] in integer canvas pixels');
    const [left, up, right, bottom] = region;
    const { x, y, w, h } = layers.get(top).bounds;
    if (left >= right || up >= bottom || left < Math.max(0, x) || up < Math.max(0, y) ||
        right > Math.min(canvasWidth, x + w) || bottom > Math.min(canvasHeight, y + h)) {
      fail('region must be nonempty and inside both canvas and top bounds');
    }
    if (!Array.isArray(offsets) || !offsets.length) fail('expected at least one offset');
    const probes = offsets.map((offset) => {
      if (!tuple(offset, 2) || !offset.some(Boolean)) fail('expected a nonzero integer [dx, dy]');
      const [dx, dy] = offset;
      let exposedPx = 0;
      let gapPx = 0;
      let x0 = right, y0 = bottom, x1 = left, y1 = up;
      for (let cy = up; cy < bottom; cy++) {
        for (let cx = left; cx < right; cx++) {
          if (foreground(cx, cy) < 160 || foreground(cx - dx, cy - dy) >= 25) continue;
          exposedPx++;
          if (base(cx, cy) >= 160) continue;
          gapPx++;
          x0 = Math.min(x0, cx);
          y0 = Math.min(y0, cy);
          x1 = Math.max(x1, cx + 1);
          y1 = Math.max(y1, cy + 1);
        }
      }
      return { offset, exposedPx, gapPx, gapRect: gapPx ? [x0, y0, x1, y1] : null };
    });
    return { top, backing, region, probes };
  });
}
