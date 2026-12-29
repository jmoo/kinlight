import type { InternalLinkKind } from '@kinlight/schema';
import { createContext } from 'svelte';

/** What following a story's link to a person or place does, or null when it leads nowhere and shows as its text. */
export type Follow = (kind: InternalLinkKind, id: string) => (() => void) | null;

const [get, set, has] = createContext<Follow>();

/** Called while a component initializes: links in stories below it follow by `follow`. */
export const provideFollow = set;

/** Called while a component initializes: how links to people and places follow, or null when nothing above provides it. */
export const useFollow = (): Follow | null => (has() ? get() : null);
