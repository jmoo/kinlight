import type { PlaceKind } from '@kinlight/schema';
import type { Ground, Leg } from '../core/ground.js';
import type { OldMap } from '../core/oldmaps.js';
import type { Streets } from '../core/streets.js';
import type { Camera } from '../sky/camera.js';
import type { Rect } from '../sky/labels.js';
import type { Rgb } from '../sky/palette.js';
import type { Scan } from './scans.js';

/** What is chosen on the ground. Place ids are the ground's. */
export interface GroundState {
  chosen: string | null;
  /** The chosen person's path, or null. */
  path: readonly string[] | null;
  /** Whether the faint web of every path is drawn. */
  web: boolean;
  /** The kinds of place turned off. */
  hidden: ReadonlySet<PlaceKind>;
}

/** A star dropping from the sky to its place, or rising back. */
export interface FallingStar {
  /** Where it stands in the sky, in CSS pixels. */
  x: number;
  y: number;
  /** The first place of its path. */
  place: string;
  color: Rgb;
  /** 0–4, as the sky draws it. */
  level: number;
}

/** One frame of the ground, worked out by the view for the renderer. */
export interface GroundFrame {
  width: number;
  height: number;
  /** Seconds, from any fixed start. */
  time: number;
  /** Names glide and fade. Off under reduced motion. */
  motion: boolean;
  camera: Camera;
  /** The part of the canvas not under panels, in CSS pixels. */
  free: Rect;
  /** Parts of the canvas the interface covers, in CSS pixels, which edge markers keep off. */
  keepClear: readonly Rect[];
  ground: Ground;
  state: GroundState;
  hovered: string | null;
  /** The place drawn for each place at this zoom. */
  standIn(id: string): string;
  /** The places drawn on their own at this zoom. */
  shown: readonly string[];
  /** The places shown for themselves: of a kind not turned off, chosen, or on the chosen path. A place shown that is not one of these stands only for places inside it. */
  wanted: ReadonlySet<string>;
  /** While a person's path shows, the places not dimmed: see `litPlaces`. Null when nothing dims. */
  lit: ReadonlySet<string> | null;
  /** The places shown that stand for a wanted place inside them. */
  holding: ReadonlySet<string>;
  web: readonly Leg[];
  /** The chosen path as drawn at this zoom. */
  path: readonly string[];
  /** Far places that an edge marker names when they are off the map. Empty while a path is chosen. */
  far: readonly string[];
  /** The streets files to draw where they cross the view: empty while streets are off. */
  streets: readonly Streets[];
  /**
   * Old maps to draw over the land and under everything else, in order, each with its picture and
   * how strongly it shows, from 0 to 1. A map `settled` has finished fading in, and the maps drawn
   * before it are kept out from under it. Empty while old maps are off.
   */
  oldMaps: readonly { map: OldMap; scan: Scan; alpha: number; settled: boolean }[];
  /** Old maps too small on screen to draw, shown by their outline and title, each with how much of it shows. */
  mapOutlines: readonly { map: OldMap; amount: number }[];
  /** Meters of ground per CSS pixel at the middle of the view. */
  metersPerPixel: number;
  /** How far down the view has come, from 0 in the sky to 1 on the ground. */
  descent: number;
  /** Stars on their way between sky and ground, with how far each has gone, from 0 to 1. */
  falling: readonly { star: FallingStar; progress: number }[];
}
