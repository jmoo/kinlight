import type { SkyScene, SkyState } from './types.js';

/** Indices into a scene's `parents`, `ties` and `cares`. */
export interface Links {
  parents: number[];
  ties: number[];
  cares: number[];
}

/** Per system, every link drawn inside it. */
export function linksBySystem(scene: SkyScene): Links[] {
  const out: Links[] = scene.systems.map(() => ({ parents: [], ties: [], cares: [] }));
  const of = (star: number) => out[scene.stars[star]!.system]!;
  scene.parents.forEach((line, i) => of(line.child).parents.push(i));
  scene.ties.forEach((tie, i) => of(tie.a).ties.push(i));
  scene.cares.forEach((care, i) => of(care.ward).cares.push(i));
  return out;
}

/**
 * The links to draw: `web` faintly, the whole system being visited; `kin` brightly, those
 * among the focused star's relatives. `kin` is null when no one is in focus.
 */
export function linksToDraw(
  scene: SkyScene,
  bySystem: readonly Links[],
  state: Pick<SkyState, 'system' | 'related'>,
  focus: number,
): { web: Links | null; kin: Links | null } {
  const web = bySystem[state.system] ?? null;
  const related = state.related;
  if (focus < 0 || !related) return { web, kin: null };
  const kin: Links = { parents: [], ties: [], cares: [] };
  scene.parents.forEach((line, i) => {
    if (related.has(line.child) && related.has(line.parent)) kin.parents.push(i);
  });
  scene.ties.forEach((tie, i) => {
    if (related.has(tie.a) && related.has(tie.b)) kin.ties.push(i);
  });
  scene.cares.forEach((care, i) => {
    if (care.carer === focus || care.ward === focus) kin.cares.push(i);
  });
  return { web, kin };
}
