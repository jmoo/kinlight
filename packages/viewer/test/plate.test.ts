import { describe, expect, it } from 'vitest';
import { plateOf } from '../src/core/plate.js';

const photo = { kind: 'photo' as const, title: 'The mill at Corran, about 1910', credit: 'Marsh family', src: 'media/aa.webp' };

describe('the picture at the head of a place’s panel', () => {
  it('is the place’s backdrop when it has one, over any picture of its own', () => {
    expect(plateOf({ backdrop: { src: 'media/bb.webp', w: 80, h: 60, credit: 'Postcard, about 1900' }, media: [photo] })).toEqual({
      image: 'media/bb.webp',
      credit: 'Postcard, about 1900',
    });
  });

  it('is otherwise the place’s first photograph, credited by its title and credit', () => {
    const map = { kind: 'map' as const, title: 'Survey of Corran', src: 'media/cc.webp' };
    expect(plateOf({ media: [map, photo, { ...photo, src: 'media/dd.webp' }] })).toEqual({
      image: 'media/aa.webp',
      credit: 'The mill at Corran, about 1910. Marsh family',
    });
  });

  it('credits a photograph with no credit by its title alone', () => {
    expect(plateOf({ media: [{ kind: 'photo', title: 'The mill.', src: 'media/aa.webp' }] })).toEqual({ image: 'media/aa.webp', credit: 'The mill' });
  });

  it('never takes a map, a document, a gravestone or a card with no picture', () => {
    expect(
      plateOf({
        media: [
          { kind: 'map', title: 'Survey', src: 'media/cc.webp' },
          { kind: 'document', title: 'Deed', src: 'media/ee.webp' },
          { kind: 'grave', title: 'Stone', src: 'media/ff.webp' },
          { kind: 'photo', title: 'Held by the county archive' },
        ],
      }),
    ).toBeNull();
  });

  it('is nothing for a place with no pictures, or no place', () => {
    expect(plateOf({})).toBeNull();
    expect(plateOf(undefined)).toBeNull();
  });
});
