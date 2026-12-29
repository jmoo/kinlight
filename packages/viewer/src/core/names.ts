import type { BundlePerson, BundlePlace } from '@kinlight/schema';

/**
 * Where a person's name is shown:
 * - `full`: the story panel's title and the hover preview;
 * - `star`: beside a star while names are chosen automatically, and in search results;
 * - `crowded`: beside every star at once, and in lists packed with names, such as the living
 *   under View as and the family buttons.
 */
export type PersonSpot = 'full' | 'star' | 'crowded';

/** The form of a person's name to show at a spot. */
export function personName(person: Pick<BundlePerson, 'name' | 'short' | 'brief'>, spot: PersonSpot): string {
  switch (spot) {
    case 'full':
      return person.name;
    case 'star':
      return person.short ?? person.name;
    case 'crowded':
      return person.brief ?? person.short ?? person.name;
  }
}

/**
 * Where a place's name is shown:
 * - `full`: the place panel's title, lists of places and links;
 * - `map`: the place's label on the map, the trail of places above it and wherever it
 *   is listed under the place it sits within, where what the place sits within is already in view.
 */
export type PlaceSpot = 'full' | 'map';

/** The form of a place's name to show at a spot. */
export function placeName(place: Pick<BundlePlace, 'name' | 'short'>, spot: PlaceSpot): string {
  switch (spot) {
    case 'full':
      return place.name;
    case 'map':
      return place.short ?? place.name;
  }
}
