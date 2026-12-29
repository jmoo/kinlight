/** FNV-1a over UTF-16 code units: a stable 32-bit hash of a string. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A value in [-1, 1) fixed by `id` and `salt`, so the same person always lands in the same place. */
export function jitter(id: string, salt: string): number {
  return (hash(id + '\u0000' + salt) % 2000) / 1000 - 1;
}

/** A seeded generator of numbers in [0, 1). */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
