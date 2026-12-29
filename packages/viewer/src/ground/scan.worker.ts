// Decodes and tones an old map's picture away from the page, and hands back its levels as images.
import { toneLevels } from './levels.js';

export interface ToneRequest {
  id: number;
  blob: Blob;
  w: number;
  h: number;
}

/** `levels` is null for bytes that are not a picture, or not of the size asked for. */
export interface ToneReply {
  id: number;
  levels: ImageBitmap[] | null;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToneRequest>) => void) | null;
  postMessage(message: ToneReply, transfer: Transferable[]): void;
};

scope.onmessage = async ({ data: { id, blob, w, h } }) => {
  try {
    const image = await createImageBitmap(blob);
    try {
      if (image.width !== w || image.height !== h) return scope.postMessage({ id, levels: null }, []);
      const levels = toneLevels(image).map((level) => (level as OffscreenCanvas).transferToImageBitmap());
      scope.postMessage({ id, levels }, levels);
    } finally {
      image.close();
    }
  } catch {
    scope.postMessage({ id, levels: null }, []);
  }
};
