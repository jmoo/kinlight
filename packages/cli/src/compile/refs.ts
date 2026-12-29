import type { Backdrop, CarerRef, ParentRef, PartnerRef, PlaceRef } from '@kinlight/schema';

export type Parent = Exclude<ParentRef, string>;

/** Someone's parent under `father` or `mother`, whichever way it is written. */
export const parentOf = (ref: ParentRef | undefined): Parent | undefined => (typeof ref === 'string' ? { id: ref } : ref);

export const parentId = (ref: ParentRef | undefined): string | undefined => parentOf(ref)?.id;

export type Partner = Exclude<PartnerRef, string>;

export const partnerOf = (ref: PartnerRef): Partner => (typeof ref === 'string' ? { id: ref } : ref);

export type Carer = Exclude<CarerRef, string>;

export const carerOf = (ref: CarerRef): Carer => (typeof ref === 'string' ? { id: ref } : ref);

export type PlaceEntry = Exclude<PlaceRef, string>;

export const placeEntry = (ref: PlaceRef): PlaceEntry => (typeof ref === 'string' ? { id: ref } : ref);

export type BackdropFile = Exclude<Backdrop, string>;

export const backdropOf = (ref: Backdrop): BackdropFile => (typeof ref === 'string' ? { file: ref } : ref);
