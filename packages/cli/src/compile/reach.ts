import { showsAtLeast, type PublishLevel } from '@kinlight/schema';
import type { FamilySource } from './read.js';
import { placeEntry } from './refs.js';

/** The places and tags a bundle holds, by id. */
export interface Published {
  places: ReadonlySet<string>;
  tags: ReadonlySet<string>;
}

/**
 * The places and tags that something published reaches. A place is reached by a `home`, by a
 * description, by the `place`, `places` or story of anyone published in full, by the story of a
 * place that is itself reached, or by being what a reached place is `within`. A tag is reached
 * by anyone published in full. Ids that name no place are passed over.
 */
export function reachable(source: FamilySource, levels: ReadonlyMap<string, PublishLevel>): Published {
  const places = new Set<string>();
  const tags = new Set<string>();
  const add = (id: string | undefined) => {
    if (id !== undefined && Object.hasOwn(source.places, id)) places.add(id);
  };
  const follow = (story: { links: readonly { id: string }[] } | undefined) => story?.links.forEach((link) => add(link.id));

  add(source.family.home);
  follow(source.description);
  for (const c of source.constellations) {
    add(c.home);
    follow(c.description);
  }
  for (const person of source.people.values()) {
    if (!showsAtLeast(levels.get(person.id)!, 'full')) continue;
    add(person.data.place);
    for (const ref of person.data.places ?? []) add(placeEntry(ref).id);
    follow(person.story);
    for (const tag of person.data.tags ?? []) tags.add(tag);
  }
  // A set visits members added while it is being walked.
  for (const id of places) {
    add(source.places[id]!.within);
    for (const { story } of source.placeStories.get(id) ?? []) follow(story);
  }
  return { places, tags };
}
