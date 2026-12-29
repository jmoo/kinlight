import { CARD_MOST } from '@kinlight/schema';

/** A card's trim size, always landscape. */
export interface CardSize {
  /** As it appears in the names of the files. */
  label: string;
  /** Inches. */
  width: number;
  height: number;
}

const MM = 1 / 25.4;

const NAMED: Record<string, readonly [width: number, height: number]> = {
  a5: [210 * MM, 148 * MM],
  a6: [148 * MM, 105 * MM],
  'half-letter': [8.5, 5.5],
  'quarter-letter': [5.5, 4.25],
  postcard: [6, 4],
};

export const SIZE_NAMES = Object.keys(NAMED);

/** Inches. */
const LEAST = { width: 5, height: 3.5 };

const unit = (name: string) => (name === 'mm' ? MM : 1);

/** Reads a size's name, or a measure such as `7x5in` or `180x120mm`. Returns what is wrong with it as text. */
export function parseSize(text: string): CardSize | string {
  const written = text.trim().toLowerCase();
  const named = Object.hasOwn(NAMED, written) ? NAMED[written] : undefined;
  if (named) return { label: written, width: named[0], height: named[1] };
  const measure = /^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(in|mm)$/.exec(written);
  if (!measure) return `\`${text}\` is not a size. Use ${SIZE_NAMES.join(', ')}, or a measure such as 7x5in or 180x120mm.`;
  const [long, short] = [Number(measure[1]), Number(measure[2])].sort((a, b) => b - a) as [number, number];
  const scale = unit(measure[3]!);
  const size = { label: `${long}x${short}${measure[3]}`, width: long * scale, height: short * scale };
  if (size.width < LEAST.width || size.height < LEAST.height) return `\`${text}\` is too small for a card. The smallest is ${LEAST.width}x${LEAST.height}in.`;
  if (size.width > CARD_MOST.side) return `\`${text}\` is too large for a card. The longest side can be ${CARD_MOST.side}in.`;
  return size;
}

/** Reads a bleed such as `0.125in` or `3mm`, in inches. Returns what is wrong with it as text. */
export function parseBleed(text: string): number | string {
  const match = /^(\d*\.?\d+)\s*(in|mm)$/.exec(text.trim().toLowerCase());
  const inches = match ? Number(match[1]) * unit(match[2]!) : 0;
  if (!(inches > 0 && inches <= CARD_MOST.bleed)) return `\`${text}\` is not a bleed. Use a length up to ${CARD_MOST.bleed}in, such as 0.125in or 3mm.`;
  return inches;
}
