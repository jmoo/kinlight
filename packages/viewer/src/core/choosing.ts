/** What is open or chosen, as far as Escape is concerned. */
export interface Open {
  /** The phone's Explore drawer. */
  drawer: boolean;
  /** The phone's search field, in the title's place. */
  finding: boolean;
  /** A place chosen on the ground. */
  place: boolean;
  /** A person's panel, showing; on the ground, over the place chosen there. */
  panel: boolean;
  /** A person chosen, their panel open or closed. */
  person: boolean;
  filter: boolean;
}

/** What one press of Escape closes or lets go of: the nearest thing open, or null when nothing is. */
export function escapeFrom(open: Open): keyof Open | null {
  const order = ['drawer', 'finding', 'panel', 'place', 'person', 'filter'] as const;
  return order.find((key) => open[key]) ?? null;
}

/**
 * Who stays chosen in the sky once a group is turned on, or off (`group` null). The sky lights a
 * chosen person's family before any group, so turning a group on lets the person go.
 */
export function afterGroup(group: string | null, person: string | null): string | null {
  return group ? null : person;
}

/**
 * Where the sky's camera turns when the choice changes: to the chosen person while their panel
 * is open, else to the whole constellation when it is not the one last framed (`framed`), else
 * nowhere. Closing a panel and letting a person go leave the camera where it is.
 */
export function aim(chosen: string | null, panel: boolean, constellation: number, framed: number): 'person' | 'constellation' | null {
  if (chosen && panel) return 'person';
  return constellation === framed ? null : 'constellation';
}

/** What is chosen on the ground: a place, and a person whose story shows over it. Choosing a person keeps the place. */
export interface GroundChoice {
  readonly place: string | null;
  readonly person: string | null;
}

/** Chooses a place on the ground, letting whoever was chosen go. */
export function pickPlace(place: string): GroundChoice {
  return { place, person: null };
}

/** Closes the panel the ground shows: a story lets its person go and gives way to the place beneath, a place gives way to the open map. */
export function closeOnGround(choice: GroundChoice): GroundChoice {
  return choice.person ? { place: choice.place, person: null } : { place: null, person: null };
}

/** The one panel the ground shows: the chosen person's story, else the chosen place. */
export function groundPanel(choice: GroundChoice): 'person' | 'place' | null {
  if (choice.person) return 'person';
  return choice.place ? 'place' : null;
}
