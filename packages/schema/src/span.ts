import type { PlaceKind } from './common.js';

/** How much ground, in meters across, a place of each kind is shown with when nothing else sets its size. */
export const PLACE_SPAN: Record<PlaceKind, number> = {
  city: 40_000,
  town: 25_000,
  port: 25_000,
  farm: 4_000,
  worship: 2_000,
  church: 2_000,
  cemetery: 1_000,
  building: 1_000,
  district: 60_000,
  county: 60_000,
  sea: 600_000,
  other: 150_000,
};

/** The margin added to each side of an extent, such as a place's land, as a fraction of its larger side. */
export const EXTENT_PAD = 0.2;
