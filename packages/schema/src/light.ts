/** What the light is measured from. Counts, not judgements. */
export interface LightInputs {
  /** Words in the story. */
  words: number;
  sources: number;
  clippings: number;
  /** Media entries that carry a file, not link-only cards. */
  pictures: number;
  tagline: boolean;
}

/**
 * How much of a story has come down, 0 (a name) to 4 (a whole life).
 * A source file may override the result with `light:`.
 */
export function computeLight(inputs: LightInputs): 0 | 1 | 2 | 3 | 4 {
  const score =
    Math.min(3, Math.floor(inputs.words / 50)) +
    Math.min(2, inputs.sources) +
    Math.min(2, inputs.clippings) +
    Math.min(2, inputs.pictures) +
    (inputs.tagline ? 1 : 0);
  if (score === 0) return 0;
  if (score <= 2) return 1;
  if (score <= 4) return 2;
  if (score <= 7) return 3;
  return 4;
}
