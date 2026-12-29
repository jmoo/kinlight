import { encode } from 'uqr';
import { CardError } from './card.js';
import { hash, rng } from './random.js';

/** Empty modules around the code: the four a reader needs, and room for the frame. */
const PAD = 6.2;

/** A QR code drawn as stars, in modules, dark on nothing. */
export interface StarCode {
  /** The side of the whole square, quiet zone included. */
  side: number;
  /** Filled. */
  stars: string;
  /** Stroked one module wide: around each corner marker and alignment mark. */
  rings: { x: number; y: number; r: number }[];
}

/** The smallest QR version that holds `text` at the highest error correction. */
export function codeVersion(text: string): number {
  return matrixOf(text, 1).version;
}

function matrixOf(text: string, version: number) {
  try {
    return encode(text, { ecc: 'H', border: 0, minVersion: version });
  } catch {
    throw new CardError('The address is too long for a code.');
  }
}

/** The side of a version's square in modules, quiet zone included. */
export function codeSide(version: number): number {
  return 17 + 4 * version + 2 * PAD;
}

/** Along either axis, the modules an alignment mark can be centered on. */
function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const size = 17 + 4 * version;
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((size - 13) / (2 * count - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => size - 7 - (count - 2 - i) * step)];
}

/**
 * Draws `text`, at the highest error correction, in a code of at least `version`. The same text
 * and version always draw the same stars.
 */
export function starCode(text: string, version: number): StarCode {
  const { data, size, version: used } = matrixOf(text, version);
  const last = size - 1;
  const markers = [
    [3, 3],
    [last - 3, 3],
    [3, last - 3],
  ] as const;
  const positions = alignmentPositions(used);
  const alignments = positions
    .flatMap((y) => positions.map((x) => [x, y] as const))
    .filter(([x, y]) => !markers.some(([mx, my]) => Math.abs(x - mx) < 5 && Math.abs(y - my) < 5));
  const covers = (centers: readonly (readonly [number, number])[], reach: number, x: number, y: number) =>
    centers.some(([cx, cy]) => Math.abs(x - cx) <= reach && Math.abs(y - cy) <= reach);

  const paths: string[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y]![x] || covers(markers, 3, x, y) || covers(alignments, 2, x, y)) continue;
      paths.push(moduleStar(x + 0.5 + PAD, y + 0.5 + PAD, rng(hash(`${x},${y}`))));
    }
  }
  const rings: StarCode['rings'] = [];
  for (const [x, y] of markers) {
    const [cx, cy] = [x + 0.5 + PAD, y + 0.5 + PAD];
    rings.push({ x: cx, y: cy, r: 3 });
    paths.push(star(cx, cy, 1.62, 1.22, 8));
  }
  for (const [x, y] of alignments) {
    const [cx, cy] = [x + 0.5 + PAD, y + 0.5 + PAD];
    rings.push({ x: cx, y: cy, r: 2 });
    paths.push(disc(cx, cy, 0.5));
  }
  return { side: codeSide(used), stars: paths.join(''), rings };
}

/** One dark module: a bright star with long points, a small star or a round one. */
function moduleStar(x: number, y: number, random: () => number): string {
  const kind = random();
  if (kind < 0.12) return star(x, y, 0.8, 0.22) + disc(x, y, 0.34);
  if (kind < 0.55) {
    const s = 0.9 + 0.2 * random();
    return star(x, y, 0.62 * s, 0.3 * s);
  }
  return disc(x, y, 0.33 + 0.1 * random());
}

function star(cx: number, cy: number, outer: number, inner: number, points = 4): string {
  const corners = Array.from({ length: 2 * points }, (_, i) => {
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    return `${(cx + r * Math.cos(angle)).toFixed(2)} ${(cy + r * Math.sin(angle)).toFixed(2)}`;
  });
  return `M${corners.join('L')}Z`;
}

/** Hazard: traced clockwise like `star`, since shapes of one path wound opposite ways cut holes in each other. */
function disc(cx: number, cy: number, r: number): string {
  const d = (2 * r).toFixed(2);
  const [radius, x, y] = [r.toFixed(2), (cx - r).toFixed(2), cy.toFixed(2)];
  return `M${x} ${y}a${radius} ${radius} 0 1 1 ${d} 0a${radius} ${radius} 0 1 1 -${d} 0Z`;
}
