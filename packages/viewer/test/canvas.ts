import { vi } from 'vitest';

/** The canvas calls made since the last `stubCanvas`, each with its arguments. */
export const calls: { name: string; args: unknown[] }[] = [];

/** A canvas that draws nothing and records what it was asked to. Text is 6 pixels a letter. */
export function fakeCanvas(): HTMLCanvasElement {
  const gradient = { addColorStop: () => {} };
  const context = new Proxy({} as Record<string, unknown>, {
    get: (held, name: string) => {
      if (name in held) return held[name];
      return (...args: unknown[]) => {
        calls.push({ name, args });
        if (name === 'measureText') return { width: String(args[0]).length * 6 };
        return name.endsWith('Gradient') ? gradient : undefined;
      };
    },
  });
  return { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement;
}

/** Makes every canvas a renderer creates a `fakeCanvas`. Undone by `vi.unstubAllGlobals`. */
export function stubCanvas(): void {
  calls.length = 0;
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal('Path2D', function Path2D() {
    return fakeCanvas().getContext('2d');
  });
}
