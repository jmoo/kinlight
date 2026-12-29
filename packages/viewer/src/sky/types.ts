import type { CareKind, Evidence, TieKind } from '@kinlight/schema';
import type { LinkKind } from '../core/constellations.js';
import type { Mode, TimeScale } from '../core/layout.js';
import type { Box } from '../core/world.js';
import type { Camera } from './camera.js';
import type { Rect } from './labels.js';

export interface Star {
  /** The name beside the star while names are chosen automatically. */
  label: string;
  /** The name beside the star while every star is named. */
  briefLabel: string;
  /** 0–4: how much of the story has come down. */
  light: number;
  living: boolean;
  placeholder: boolean;
  /** Index into the lineage palette, or -1. */
  lineage: number;
  /** Index into `SkyScene.systems`. */
  system: number;
}

export interface ParentLine {
  child: number;
  parent: number;
  evidence?: Evidence;
}

/** A couple. Two people who parted, or who only share a child, have none. */
export interface TieLine {
  a: number;
  b: number;
  kind?: TieKind;
}

export interface CareLine {
  carer: number;
  ward: number;
  kind?: CareKind;
}

/** A link between two systems, drawn leaving the near one toward the far one. */
export interface BridgeLine {
  a: number;
  b: number;
  kind: LinkKind;
}

/** One tree of the sky as drawn: its stars, its date scales and its name. */
export interface SceneSystem {
  title: string;
  /** World position of the system's own origin, where its date scales are centred. */
  offset: { x: number; y: number };
  scale: TimeScale;
  members: number[];
  /** World box holding the system in every mode. */
  bounds: Box;
}

/** A family line's name, set faintly over the members it is drawn among. */
export interface AtlasLabel {
  label: string;
  members: number[];
}

/** Everything about the sky that changes only when a new bundle is loaded. */
export interface SkyScene {
  stars: Star[];
  /** Links inside one system. */
  parents: ParentLine[];
  ties: TieLine[];
  cares: CareLine[];
  bridges: BridgeLine[];
  atlas: AtlasLabel[];
  /** At least one. */
  systems: SceneSystem[];
}

/** The drawn silhouette along the horizon. */
export type Backdrop = 'town' | 'farm' | 'hills' | 'church' | 'cemetery' | 'building' | 'county' | 'port';

/** What is being looked at. Indices are into `SkyScene.stars`; -1 for none. */
export interface SkyState {
  mode: Mode;
  /** The system being visited. */
  system: number;
  selected: number;
  hovered: number;
  /** Stars kept bright around the focus; everything else dims. Null when nothing is focused. */
  related: ReadonlySet<number> | null;
  /** The line of kinship to the chosen "you", drawn in gold. */
  path: ReadonlySet<number> | null;
  /** Stars matching a filter, kept bright when nothing is focused. */
  highlight: ReadonlySet<number> | null;
  names: 'auto' | 'all' | 'none';
  hue: 'light' | 'lineage';
  backdrop: Backdrop;
}

export interface Frame {
  /** CSS pixels. */
  width: number;
  height: number;
  /** Seconds since the sky started. */
  time: number;
  /** Twinkle and other ambient movement. Off under reduced motion. */
  motion: boolean;
  camera: Camera;
  /** World positions this frame, x,y pairs. */
  positions: Float64Array;
  /** Screen positions this frame, x,y pairs, filled in by the caller. */
  screen: Float64Array;
  /** Insets the sky is framed inside, in CSS pixels. */
  insets: Insets;
  /** Zoomed out far enough to see every system as a cluster. Never with one system. */
  overview: boolean;
  /** A journey to another system under way: its index, and progress from 0 to 1. */
  travel: { to: number; progress: number } | null;
  /** What the page draws over the canvas now, in canvas CSS pixels. Measured when called. */
  covered: () => readonly Rect[];
}

/** Something drawn that a pointer can pick besides a star. */
export type Target = { bridge: number } | { system: number };

export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Draws the sky. The canvas implementation is one; anything that can draw the same
 * frame from the same inputs can replace it.
 */
export interface Renderer {
  setScene(scene: SkyScene): void;
  resize(width: number, height: number, dpr: number): void;
  /** Draws one frame. Returns true while something it owns (a fade, a transition) is still moving. */
  draw(frame: Frame, state: SkyState): boolean;
  /** How close, in CSS pixels, a pointer must be to a star to pick it at this zoom. */
  hitRadius(star: Star, zoom: number): number;
  /** The marker or cluster drawn under a canvas point in the last frame, or with `lines` the link line. */
  target(x: number, y: number, lines: boolean): Target | null;
  /** The star whose name was drawn under a canvas point in the last frame, or -1. */
  labelAt(x: number, y: number): number;
  destroy(): void;
}
