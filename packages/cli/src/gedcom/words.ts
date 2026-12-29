import type { CareKind, TieEnd, TieKind } from '@kinlight/schema';

/**
 * The words export writes where GEDCOM 5.5.1 has a line for a thing but no tag of its own for it,
 * and that import knows again. Import compares them without regard to case.
 */

/** `TYPE` of the `EVEN` that says a couple were one, by the kind of tie. Being married or engaged has a tag. */
export const TIE_TYPE: Record<Exclude<TieKind, 'married' | 'engaged'> | 'unsaid', string> = { partner: 'Partnership', unsaid: 'Couple' };

/** `TYPE` of the `EVEN` that says how a tie ended. A marriage's divorce or annulment has a tag. */
export const END_TYPE: Record<TieEnd | 'unsaid', string> = {
  divorce: 'Ended by divorce',
  annulment: 'Ended by annulment',
  separation: 'Separation',
  death: 'Ended by death',
  unknown: 'Ended, not known how',
  unsaid: 'Ended',
};

/** `RELA` of the `ASSO` from someone to a person who raised them. */
export const CARER_RELA: Record<CareKind | 'unsaid', string> = {
  guardian: 'guardian',
  adoptive: 'adoptive parent',
  foster: 'foster parent',
  step: 'step-parent',
  unsaid: 'carer',
};

/** `TYPE` of the `EVEN` that holds the place someone is most associated with. */
export const HOME_TYPE = 'Associated place';
/** `TYPE` of the `EVEN` that holds another place in someone's life. */
export const PLACE_TYPE = 'Place in their life';

/** `TYPE` of the `NAME` that describes someone whose name is not known. */
export const PLACEHOLDER_TYPE = 'not known';
