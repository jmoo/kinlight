export type Rgb = readonly [number, number, number];

/** Star color by light, from a cool faint name to a warm whole life. */
export const LIGHT_COLORS: readonly Rgb[] = [
  [128, 140, 170],
  [192, 212, 250],
  [246, 243, 232],
  [255, 228, 170],
  [255, 198, 96],
];
/** The living stand apart from the light scale. */
export const LIVING_COLOR: Rgb = [255, 214, 196];
export const PLACEHOLDER_COLOR: Rgb = [197, 140, 240];
export const LINEAGE_COLORS: readonly Rgb[] = [
  [243, 201, 105],
  [240, 154, 106],
  [232, 122, 144],
  [197, 140, 240],
  [127, 184, 255],
  [111, 214, 208],
  [143, 227, 154],
  [215, 227, 122],
];
export const TRUNK_COLOR: Rgb = [240, 238, 228];
/** Lines between a carer and the person they raised. */
export const CARE_COLOR: Rgb = [140, 206, 196];
export const CARE_DASH = [7, 3, 1.5, 3];
export const PARENT_COLOR: Rgb = [226, 222, 208];
export const TIE_COLOR: Rgb = [233, 167, 154];

/** Per light level 0–4, with the living drawn at level 2. Sizes are CSS pixels at zoom 1. */
export const CORE = [1.6, 2.1, 2.5, 3.1, 3.9];
export const HALO = [4.5, 6.4, 8, 11, 14.5];
export const ALPHA = [0.62, 0.8, 0.92, 1, 1];
export const LIVING_LEVEL = 2;

export const rgba = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif';
export const SANS = 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif';
