/** What the viewer remembers about one family on this device. */
export interface Remembered {
  /** The introduction was closed, for a sky without constellations. */
  seen?: boolean;
  /** The constellations whose introduction was closed. */
  seenIn?: string[];
  /** Chosen under View as; empty for nobody in particular. */
  you?: string;
}

const keyFor = (title: string, generated: string) => `kinlight:${title}|${generated}`;
/** Kept across rebuilds of the bundle, unlike `keyFor`. */
const choiceKeyFor = (title: string) => `kinlight:${title}`;

/** The id of the constellation this device chose for the family, or null. */
export function recallChoice(title: string): string | null {
  try {
    const raw = localStorage.getItem(choiceKeyFor(title));
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== 'object' || value === null) return null;
    const { constellation } = value as { constellation?: unknown };
    return typeof constellation === 'string' ? constellation : null;
  } catch {
    return null;
  }
}

export function rememberChoice(title: string, constellation: string): void {
  try {
    localStorage.setItem(choiceKeyFor(title), JSON.stringify({ constellation }));
  } catch {
    // Private browsing or a full store: the chooser shows again next time.
  }
}

/** Records that the introduction of constellation `id` was seen. */
export function rememberSeen(title: string, generated: string, id: string): void {
  const seenIn = recall(title, generated).seenIn ?? [];
  if (!seenIn.includes(id)) remember(title, generated, { seenIn: [...seenIn, id] });
}

export function recall(title: string, generated: string): Remembered {
  try {
    const raw = localStorage.getItem(keyFor(title, generated));
    const value: unknown = raw ? JSON.parse(raw) : {};
    return typeof value === 'object' && value !== null ? (value as Remembered) : {};
  } catch {
    return {};
  }
}

export function remember(title: string, generated: string, patch: Remembered): void {
  try {
    localStorage.setItem(keyFor(title, generated), JSON.stringify({ ...recall(title, generated), ...patch }));
  } catch {
    // Private browsing or a full store: the splash shows again next time, nothing worse.
  }
}
