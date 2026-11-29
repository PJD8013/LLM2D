/**
 * Gives the pixels of a flat picture to body parts by their bones. Made for painted pictures,
 * where an arm and the body share one colour and no outline separates them, so colour regions
 * cannot tell the parts apart:
 *
 * - Every part grows from its bones (seeds along the bone lines) and from the pixels already
 *   given to it (regions, polygons), and each pixel goes to the part that reaches it first.
 * - Colour edges cost extra to cross (brush texture below a noise floor does not), so borders
 *   settle on the shading lines, trim and outlines between parts.
 * - Thick parts get a lead: each seed starts as far ahead as the figure is thick there (its
 *   distance to the figure's edge, capped by the part's typical thickness), so a pixel goes to
 *   the part whose surface is nearest and the border between a body and an arm lands at the edge
 *   of the arm, not halfway between their bones. (A part lying over another inside the figure,
 *   such as a scarf over a coat, reads thicker than it is: pin it with regions if it spreads.)
 * - No seeds near a joint between two parts (the border there is found by growth) or within the
 *   reach of a part in front (where a front part covers a back one, its pixels are the front's).
 */
import { distanceTransform } from './image.ts';

type Pt = [number, number];

export interface CarvePart {
  name: string;
  /** Bone segments in picture pixels: a = joint, b = tip (equal for a point). */
  bones: { a: Pt; b: Pt }[];
  /** Joints with other parts, with the other part's index. */
  joints: { at: Pt; other: number }[];
}

export interface CarveResult {
  /** Per part: its typical half-thickness around its bones (px). */
  radius: number[];
  /** Per part: number of seed pixels used. */
  seeds: number[];
  warnings: string[];
}

export interface CarveOptions {
  /** Cost of crossing a colour edge, in pixels per unit of colour difference. Default 60. */
  edgeCost?: number;
  /** Colour difference per pixel ignored as brush texture (0..1.7). Default 0.03. */
  noise?: number;
}

/**
 * Labels the `free` pixels of `owner` (in place). `owner` holds parts already given (sources for
 * parts that have bones), `parts` are back to front. Pixels in `pass` (outline strokes handed out
 * later) can be crossed but are not labelled. Free pixels no part reaches stay -1.
 */
export function carveByBones(
  data: ArrayLike<number>,
  w: number,
  h: number,
  owner: Int16Array,
  free: Uint8Array,
  parts: CarvePart[],
  pass?: Uint8Array,
  options: CarveOptions = {},
): CarveResult {
  const edgeCost = options.edgeCost ?? 60;
  const noise = options.noise ?? 0.03;
  const n = w * h;
  const P = parts.length;
  const warnings: string[] = [];
  const solid = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] >= 128) solid[i] = 1;
  const grows = parts.map((p) => p.bones.length > 0);

  // Colours smoothed over 3x3 opaque pixels, so brush texture does not read as an edge.
  const col = new Float32Array(n * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!data[i * 4 + 3]) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let c = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!data[j * 4 + 3]) continue;
          r += data[j * 4];
          g += data[j * 4 + 1];
          b += data[j * 4 + 2];
          c++;
        }
      col[i * 3] = r / c;
      col[i * 3 + 1] = g / c;
      col[i * 3 + 2] = b / c;
    }
  const diff = (i: number, j: number) =>
    Math.hypot(col[i * 3] - col[j * 3], col[i * 3 + 1] - col[j * 3 + 1], col[i * 3 + 2] - col[j * 3 + 2]) / 255;

  /** Calls fn for points along a segment, one pixel apart. */
  const along = (a: Pt, b: Pt, fn: (x: number, y: number) => void) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len));
    for (let s = 0; s <= steps; s++) fn(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps);
  };
  const at = (x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= w || yi >= h ? -1 : yi * w + xi;
  };
  const segDist = (x: number, y: number, a: Pt, b: Pt) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  };

  // A first guess at each part's half-thickness: the median distance to the figure's edge along
  // its bones.
  const dtFigure = distanceTransform(solid, w, h);
  const radius = parts.map((p) => {
    const vals: number[] = [];
    for (const { a, b } of p.bones)
      along(a, b, (x, y) => {
        const i = at(x, y);
        if (i >= 0 && solid[i]) vals.push(dtFigure[i]);
      });
    vals.sort((x, y) => x - y);
    return vals.length ? Math.max(2, vals[Math.floor(vals.length / 2)]) : 0;
  });
  const known = radius.filter((r) => r > 0).sort((x, y) => x - y);
  const fallback = known.length ? known[Math.floor(known.length / 2)] : 4;
  parts.forEach((p, k) => {
    if (p.bones.length && !radius[k]) radius[k] = fallback;
  });

  const label = new Int16Array(n).fill(-1);
  const dist = new Float32Array(n).fill(Infinity);
  const seedCount = new Array<number>(P).fill(0);
  for (let i = 0; i < n; i++)
    if (owner[i] >= 0 && grows[owner[i]]) {
      label[i] = owner[i];
      dist[i] = 0;
    }

  // ---- Seeds, front parts first: a back part's seeds avoid them ----
  const place = (k: number, frontRule: boolean) => {
    const placed: number[] = [];
    for (const { a, b } of parts[k].bones)
      along(a, b, (x, y) => {
        const i = at(x, y);
        if (i < 0 || !free[i] || !solid[i] || label[i] >= 0) return;
        // Joints with other parts: the border there comes from growth, not from a seed. The
        // gap is as wide as the thinner part, and no wider than the figure there (a neck).
        for (const j of parts[k].joints) {
          const ji = at(j.at[0], j.at[1]);
          const r = Math.min(radius[k], radius[j.other] || radius[k], ji >= 0 && solid[ji] ? Math.max(2, dtFigure[ji]) : Infinity);
          if (Math.hypot(x - j.at[0], y - j.at[1]) < r) return;
        }
        // Within the reach of a part in front: those pixels are the front part's.
        if (frontRule)
          for (let q = k + 1; q < P; q++) {
            if (!grows[q]) continue;
            for (const s of parts[q].bones) if (segDist(x, y, s.a, s.b) < radius[q]) return;
          }
        label[i] = k;
        placed.push(i);
      });
    return placed;
  };
  for (let k = P - 1; k >= 0; k--) {
    if (!grows[k]) continue;
    let placed = place(k, true);
    // Bones hidden entirely behind a front part still need somewhere to start.
    if (!placed.length) {
      placed = place(k, false);
      if (placed.length) warnings.push(`${parts[k].name}: its bones lie under a part in front; it was seeded there anyway`);
    }
    seedCount[k] = placed.length;
    if (!placed.length) continue;
    // The part's thickness where it is seen (not where its bones run under a front part).
    const d = placed.map((i) => dtFigure[i]).sort((x, y) => x - y);
    radius[k] = Math.max(2, d[Math.floor(d.length / 2)]);
    for (const i of placed) dist[i] = -Math.min(dtFigure[i], radius[k] * 1.5);
  }

  const done = new Uint8Array(n);
  grow(w, h, label, dist, done, (j) => free[j] === 1 || pass?.[j] === 1, (i, j, len) => len + edgeCost * Math.max(0, diff(i, j) - noise * len));

  for (let k = 0; k < P; k++)
    if (grows[k] && !seedCount[k] && !label.some((l) => l === k)) warnings.push(`${parts[k].name}: none of its bones lies on the picture`);
  for (let i = 0; i < n; i++) if (free[i] && label[i] >= 0) owner[i] = label[i];
  return { radius, seeds: seedCount, warnings };
}

/**
 * Multi-source Dijkstra over 8-connected pixels: every pixel with a finite `dist` is a source
 * with its `label`; others are reached through pixels `open` allows, at `cost` per step.
 */
function grow(
  w: number,
  h: number,
  label: Int16Array,
  dist: Float32Array,
  done: Uint8Array,
  open: (j: number) => boolean,
  cost: (i: number, j: number, len: number) => number,
) {
  const n = w * h;
  let size = 0;
  let heapIdx = new Int32Array(1024);
  let heapKey = new Float32Array(1024);
  const push = (i: number, key: number) => {
    if (size === heapIdx.length) {
      const ni = new Int32Array(size * 2);
      ni.set(heapIdx);
      heapIdx = ni;
      const nk = new Float32Array(size * 2);
      nk.set(heapKey);
      heapKey = nk;
    }
    let c = size++;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heapKey[p] <= key) break;
      heapIdx[c] = heapIdx[p];
      heapKey[c] = heapKey[p];
      c = p;
    }
    heapIdx[c] = i;
    heapKey[c] = key;
  };
  const pop = (): number => {
    const top = heapIdx[0];
    const lastI = heapIdx[--size];
    const lastK = heapKey[size];
    let c = 0;
    for (;;) {
      let m = c * 2 + 1;
      if (m >= size) break;
      if (m + 1 < size && heapKey[m + 1] < heapKey[m]) m++;
      if (heapKey[m] >= lastK) break;
      heapIdx[c] = heapIdx[m];
      heapKey[c] = heapKey[m];
      c = m;
    }
    heapIdx[c] = lastI;
    heapKey[c] = lastK;
    return top;
  };
  for (let i = 0; i < n; i++) if (label[i] >= 0 && Number.isFinite(dist[i])) push(i, dist[i]);
  const step = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];
  while (size) {
    const i = pop();
    if (done[i]) continue;
    done[i] = 1;
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy, len] of step) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (done[j] || !open(j)) continue;
      const nd = dist[i] + cost(i, j, len);
      if (nd < dist[j]) {
        dist[j] = nd;
        label[j] = label[i];
        push(j, nd);
      }
    }
  }
}
