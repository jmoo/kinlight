import { PUBLISH_LEVELS, type PublishLevel } from './common.js';
import { dateSpan, parseDate } from './dates.js';
import type { SourceLiving, SourcePerson } from './source.js';

/**
 * What a person's file says about whether they are living, on the day `now`, in UTC.
 * - `living`: it says so.
 * - `unmarked`: nothing in it settles it.
 * - `not-living`: they have a `died` date, are marked `living: false`, or were certainly born
 *   more than `presumedDeadAfter` years before.
 */
export type LifeStatus = 'living' | 'unmarked' | 'not-living';

export function lifeStatus(person: Pick<SourcePerson, 'living' | 'born' | 'died'>, presumedDeadAfter: SourceLiving['presumed_dead_after'], now: Date): LifeStatus {
  if (person.living) return 'living';
  if (person.living === false || person.died !== undefined) return 'not-living';
  const born = person.born === undefined ? null : parseDate(person.born);
  if (!born || presumedDeadAfter === 'never') return 'unmarked';
  const limit = (now.getUTCFullYear() - presumedDeadAfter) * 10_000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
  return dateSpan(born).last < limit ? 'not-living' : 'unmarked';
}

/** How much of a person is published: what their own file asks for, or else what the family's `living` settings give someone of their status. */
export function publishLevel(person: Pick<SourcePerson, 'living' | 'born' | 'died' | 'publish'>, living: SourceLiving, now: Date): PublishLevel {
  if (person.publish) return person.publish;
  const status = lifeStatus(person, living.presumed_dead_after, now);
  return status === 'living' || (status === 'unmarked' && living.unmarked === 'living') ? living.show : 'full';
}

/** Whether `level` publishes everything `least` does. */
export const showsAtLeast = (level: PublishLevel, least: PublishLevel): boolean => PUBLISH_LEVELS.indexOf(level) >= PUBLISH_LEVELS.indexOf(least);

/** The one of two levels that publishes less. */
export const stricter = (a: PublishLevel, b: PublishLevel): PublishLevel => (showsAtLeast(a, b) ? b : a);
