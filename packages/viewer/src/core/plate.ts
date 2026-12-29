import type { BundlePlace } from '@kinlight/schema';

/** The picture at the head of a panel, with the line that credits it. */
export interface PlatePicture {
  /** A bundle path. */
  image: string;
  credit?: string;
}

/**
 * The picture at the head of a place's panel, and of the story of a person who lived there:
 * the place's `backdrop`, else the first photograph among the place's own pictures, credited by
 * its title and credit. Null when the place has neither, and a skyline is drawn instead. A map,
 * a document or a gravestone is never taken: only a photograph stands in for the place.
 */
export function plateOf(place: Pick<BundlePlace, 'backdrop' | 'media'> | undefined): PlatePicture | null {
  if (!place) return null;
  if (place.backdrop) return { image: place.backdrop.src, ...(place.backdrop.credit ? { credit: place.backdrop.credit } : {}) };
  const photo = place.media?.find((m) => m.kind === 'photo' && m.src);
  if (!photo?.src) return null;
  const credit = [photo.title.replace(/[.\s]+$/, ''), photo.credit].filter(Boolean).join('. ');
  return { image: photo.src, ...(credit ? { credit } : {}) };
}
