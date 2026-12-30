<script lang="ts">
  import type { PlaceKind } from '@kinlight/schema';
  import { onMount, tick, untrack } from 'svelte';
  import { type Here, nextStep, readSpot, resolve, type Spot, STEPS, type Step, type World, Recorder, writeSpot } from '../core/address.js';
  import { afterGroup, aim, closeOnGround, escapeFrom, type GroundChoice, groundPanel, pickPlace } from '../core/choosing.js';
  import { eraOf, lifespan } from '../core/dates.js';
  import { findFilter } from '../core/filters.js';
  import type { Ground } from '../core/ground.js';
  import type { Mode } from '../core/layout.js';
  import { creditOf, type OldMap } from '../core/oldmaps.js';
  import { groundPlaceIds, kindOf, lookup } from '../core/places.js';
  import { GROUND_WORDS, SEARCH_WORDS } from '../core/words.js';
  import type { FallingStar } from '../ground/types.js';
  import type { GroundView } from '../ground/view.js';
  import type { Rect } from '../sky/labels.js';
  import { LIGHT_COLORS, LIVING_COLOR, LIVING_LEVEL } from '../sky/palette.js';
  import { backdropFor } from '../sky/scenes.js';
  import type { Sky } from '../sky/sky.js';
  import Caption from './Caption.svelte';
  import Explore from './Explore.svelte';
  import { provideFollow } from './follow.js';
  import Legend from './Legend.svelte';
  import type { Model } from './model.js';
  import Modes from './Modes.svelte';
  import Options from './Options.svelte';
  import Panel from './Panel.svelte';
  import { type Direction, relationLine, viewable, walk } from './people.js';
  import Search from './Search.svelte';
  import SkyCanvas from './SkyCanvas.svelte';
  import Splash from './Splash.svelte';
  import { recall, remember, rememberSeen } from './storage.js';
  import Tooltip from './Tooltip.svelte';

  let {
    model,
    system,
    welcomed = false,
  }: {
    model: Model;
    /** The constellation the visit opens at, decided on arrival. */
    system: number;
    /** The opening constellation's introduction was just shown, so it does not open. */
    welcomed?: boolean;
  } = $props();

  const manifest = untrack(() => model.loaded.manifest);
  const many = untrack(() => model.constellations.length > 1);
  const memory = recall(manifest.family.title, manifest.generated);
  const params = new URL(location.href).searchParams;
  const linked = params.get('p');
  const groundAsked = readSpot(params).ground;
  const placeAsked = params.get('at');

  type Lazy = typeof import('../ground/index.js');

  let family = $derived(model.family);
  let layout = $derived(model.layout);
  let site = $derived(model.loaded.site);

  const initial = linked && untrack(() => model.family.has(linked)) ? linked : null;
  let current = $state(untrack(() => system));
  let constellation = $derived(model.constellations[current]!);
  let selected = $state<string | null>(initial);
  /** The chosen person whose panel was closed: they stay chosen, with no panel. */
  let closedFor = $state<string | null>(null);
  let hovered = $state<{ id: string; x: number; y: number } | null>(null);
  let chosen = $state<string | null | undefined>(
    memory.you === undefined ? undefined : untrack(() => viewable(model.family, memory.you)),
  );
  let you = $derived(chosen !== undefined ? chosen : viewable(family, constellation.anchor));
  let mode = $state<Mode>('dome');
  let filterKey = $state<string | null>(null);
  let names = $state<'auto' | 'all' | 'none'>('auto');
  let hue = $state<'light' | 'lineage'>('light');
  let splash = $state(!initial && !untrack(() => welcomed) && !seen(untrack(() => current)));
  let drawer = $state(false);
  /** On a narrow screen, whether the search field has taken the title's place. */
  let finding = $state(false);
  let flying = $state(false);
  let width = $state(innerWidth);
  let height = $state(innerHeight);
  let sky = $state.raw<Sky | null>(null);
  let search: Search | undefined = $state();
  let panel: Panel | undefined = $state();
  let heading: HTMLHeadingElement | undefined = $state();
  let announcement = $state('');
  let arrived = '';

  /** The places on the ground of the constellation being visited. */
  let mapIds = $derived(groundPlaceIds(constellation.members.map((id) => family.get(id)!), family.data.places));
  let view = $state<'sky' | 'ground'>(groundAsked && untrack(() => mapIds.size > 0) ? 'ground' : 'sky');
  let onGround = $derived(view === 'ground');
  /** How far the sky has risen out of view, from 0 to 1. */
  let lift = $state(untrack(() => (view === 'ground' ? 1 : 0)));
  /** Going down or coming up. */
  let moving = $state(false);
  /** Opening on the ground, as the address asked. */
  let opening = $state(untrack(() => view === 'ground'));
  /** Where Back or Forward asked to go, while the viewer is being brought there. */
  let goal = $state.raw<Spot | null>(null);
  /** Steps left to reach `goal`. */
  let stepsLeft = 0;
  const recorder = new Recorder();
  /** The chosen place on the ground; a chosen person's story shows over it. */
  let place = $state<string | null>(null);
  /** Whether the ground draws the web of every path. */
  let web = $state(false);
  /** Whether the ground draws today's streets, where a place has them. */
  let streets = $state(true);
  /** The kinds of place the ground leaves off, for this visit. */
  let hiddenKinds = $state.raw<ReadonlySet<PlaceKind>>(new Set());
  /** The credits of the streets the map draws now. */
  let credits = $state.raw<readonly string[]>([]);
  let oldMaps = $state(false);
  /** How strongly old maps show, for this visit. */
  let mapStrength = $state(0.7);
  /** The old map drawn over the others where they overlap; null for the latest. */
  let pickedMap = $state<string | null>(null);
  /** The old maps the map draws now, and those among them a visitor can choose between. */
  let mapsDrawn = $state.raw<readonly OldMap[]>([]);
  let mapChoices = $state.raw<readonly OldMap[]>([]);
  let creditBox: HTMLDivElement | undefined = $state();
  let lazy = $state.raw<Lazy | null>(null);
  let groundView = $state.raw<GroundView | null>(null);
  let placePanel: { focusHeading(): void } | undefined = $state();
  let titleBar: HTMLDivElement | undefined = $state();
  let modesBox: HTMLDivElement | undefined = $state();
  let optionsBox: HTMLDivElement | undefined = $state();
  let switchesBox: HTMLDivElement | undefined = $state();
  let zoomBox: HTMLDivElement | undefined = $state();
  let dockBox: HTMLDivElement | undefined = $state();
  let railBox: HTMLElement | undefined = $state();
  let downBox: HTMLDivElement | undefined = $state();
  let captionBox: HTMLDivElement | undefined = $state();
  let legendBox: HTMLDivElement | undefined = $state();
  let hintBox: HTMLParagraphElement | undefined = $state();
  const built = new Map<number, Ground | null>();
  let ground = $derived(lazy ? groundOf(lazy, current) : null);
  let GroundCanvas = $derived(lazy?.GroundCanvas);
  let PlacePanel = $derived(lazy?.PlacePanel);
  let GroundExplore = $derived(lazy?.GroundExplore);
  let Trail = $derived(lazy?.Trail);
  let hasStreets = $derived(!!ground?.places.some((p) => p.place.streets));
  let hasOldMaps = $derived(!!ground?.places.some((p) => p.place.maps?.length));
  let Kinds = $derived(lazy?.Kinds);
  let OldMaps = $derived(lazy?.OldMaps);
  /** The lines of credit for what the map draws now: each old map, then the streets. */
  let creditLines = $derived(
    onGround
      ? [
          ...(oldMaps ? mapsDrawn.map((m) => `${GROUND_WORDS.oldMapCredit} ${creditOf(m)}`) : []),
          ...(streets && credits.length ? [`${GROUND_WORDS.streetsCredit} ${credits.join(' · ')}`] : []),
        ]
      : [],
  );
  /** The kinds of place on the ground, when there is a choice to make. */
  let kinds = $derived(lazy && ground ? lazy.kindsOf(ground) : []);

  /** A phone either way up: narrow, or wide but short. */
  let compact = $derived(width < 900 || height < 500);
  let sheet = $derived(width < 720);
  let person = $derived(selected ? family.get(selected) : undefined);
  let panelOpen = $derived(!!person && closedFor !== selected);
  let groundChoice = $derived<GroundChoice>({ place, person: panelOpen ? selected : null });
  let showing = $derived<'person' | 'place' | null>(onGround ? groundPanel(groundChoice) : panelOpen ? 'person' : null);
  let filters = $derived(model.filters[current]!);
  let filter = $derived(findFilter(filters, filterKey));
  let focus = $derived(selected ?? hovered?.id ?? null);
  let cared = $derived(family.people.some((p) => family.carers(p.id).length > 0));
  const at = (id: string) => layout.index.get(id)!;
  const indices = (ids: Iterable<string>) => {
    const out = new Set<number>();
    for (const id of ids) out.add(at(id));
    return out;
  };
  let path = $derived(you && focus ? model.kinship.path(you, focus) : null);
  let related = $derived.by(() => {
    if (!focus) return null;
    const ids = new Set([...family.ancestors(focus), ...family.descendants(focus)]);
    for (const m of family.partners(focus)) ids.add(m.id);
    for (const c of [...family.carers(focus), ...family.raised(focus)]) ids.add(c.id);
    if (path) for (const id of path) ids.add(id);
    return indices(ids);
  });
  /** The places as the land of the constellation being visited shows them. */
  let places = $derived(model.places[current]!);
  let home = $derived(lookup(places, constellation.home));
  let shownPlace = $derived(person ? lookup(places, person.place) : home);
  let backdrop = $derived(backdropFor(shownPlace && kindOf(shownPlace)));
  let when = $derived(person ? eraOf(person) : '');
  /** The room the bottom row of controls takes on a narrow screen. */
  const DOCK = 56;
  let legendHeight = $state(0);
  let legendShown = $derived(!compact && !panelOpen && !onGround);
  /** How far the zoom buttons sit above the bottom edge: over the legend when it shows. */
  let zoomLift = $derived(legendShown ? legendHeight + 28 : compact ? 22 + DOCK : 22 + 15 * Math.max(0, creditLines.length - 1));
  let insets = $derived({
    left: !compact && !showing ? 270 : 0,
    right: showing && !sheet ? Math.min(440, width) : 0,
    top: 70,
    bottom: showing && sheet ? height * 0.62 : onGround ? (compact ? DOCK + 30 : 40) : Math.min(height * 0.19, 165) * 0.7,
  });

  $effect(() => {
    sky?.update({
      mode,
      system: current,
      selected: selected ? at(selected) : -1,
      hovered: hovered ? at(hovered.id) : -1,
      related,
      path: path ? indices(path) : null,
      highlight: filter ? indices(filter.ids) : null,
      names,
      hue,
      backdrop,
    });
  });

  /** The constellation the sky last turned to, whole or by a person in it. */
  let framed = -1;

  $effect(() => {
    const s = sky;
    if (!s) return;
    s.setInsets(insets);
    const id = selected;
    const open = panelOpen;
    const to = current;
    untrack(() => {
      if (flying) return;
      const turn = aim(id, open, to, framed);
      framed = to;
      if (turn === 'person') s.lookAt(at(id!));
      else if (turn === 'constellation') s.fit();
    });
  });

  $effect(() => {
    const v = groundView;
    const g = ground;
    if (v && g) untrack(() => v.setGround(g));
  });

  $effect(() => {
    groundView?.update({ chosen: place, path: selected ? (ground?.paths.get(selected) ?? null) : null, web, hidden: hiddenKinds });
  });

  $effect(() => {
    groundView?.setInsets(insets);
  });

  $effect(() => {
    const v = groundView;
    const mod = lazy;
    if (!v || !mod) return;
    const from = model.loaded.manifestUrl;
    v.setStreets(streets ? (path) => mod.loadStreets(fetch, from, path) : null);
  });

  $effect(() => {
    const v = groundView;
    const mod = lazy;
    if (!v || !mod) return;
    const from = model.loaded.manifestUrl;
    v.setOldMaps(oldMaps && hasOldMaps ? (map) => mod.loadScan(fetch, from, map.src, map) : null);
  });

  $effect(() => {
    groundView?.setMapStyle({ strength: mapStrength, picked: pickedMap });
  });

  $effect(() => {
    const next = writeSpot(location.href, { c: many ? constellation.id : null, p: selected, ground: onGround, at: onGround ? place : null });
    const busy = moving || flying || opening || goal !== null;
    untrack(() => {
      const how = recorder.record(next, location.href, busy);
      if (how === 'push') history.pushState(null, '', next);
      else if (how === 'replace') history.replaceState(history.state, '', next);
    });
  });

  $effect(() => {
    if (goal && !moving && !flying && !opening) untrack(restore);
  });

  onMount(() => {
    if (untrack(() => onGround)) void openOnGround().finally(() => (opening = false));
    const onpopstate = () => {
      goal = readSpot(new URL(location.href).searchParams);
      stepsLeft = STEPS;
    };
    addEventListener('popstate', onpopstate);
    return () => removeEventListener('popstate', onpopstate);
  });

  const world: World = {
    constellations: untrack(() => model.constellations.map((c) => c.id)),
    systemOf: (id) => (family.has(id) ? model.systemOf(id) : null),
    placesOn: (system) => groundPlaceIds(model.constellations[system]!.members.map((id) => family.get(id)!), family.data.places),
  };

  function here(): Here {
    return { system: current, person: selected, ground: onGround, place: onGround ? place : null };
  }

  /** Steps toward `goal` until a move is under way, the viewer is there, or the steps run out; then the address is replaced with where it is. */
  function restore(): void {
    while (goal && !moving && !flying && !opening) {
      const step = stepsLeft-- > 0 ? nextStep(here(), resolve(goal, here(), world)) : null;
      if (!step) {
        goal = null;
        recorder.replaceNext();
        return;
      }
      take(step);
    }
  }

  function take(step: Step): void {
    switch (step.kind) {
      case 'travel':
        travel(step.system, step.person);
        break;
      case 'down': {
        const { person, place: at } = step;
        void goDown((gv) => {
          chooseOnGround({ place: at, person });
          afterLayout(() => {
            const path = person ? ground?.paths.get(person) : undefined;
            if (at) gv.showPlace(at, true);
            else if (path) gv.showPlaces(path, true);
            else gv.showHome(true);
          });
        });
        break;
      }
      case 'up':
        goUp();
        break;
      case 'choose':
        if (!onGround) choose(step.person);
        else restoreOnGround(step);
        break;
    }
  }

  /** Chooses on the ground as Back or Forward asked: flies to the place, else frames the person's path, else leaves the map where it is. */
  function restoreOnGround(choice: GroundChoice): void {
    chooseOnGround(choice);
    const at = choice.place;
    if (at) afterLayout(() => groundView?.showPlace(at));
    else if (choice.person) framePath(choice.person);
  }

  /** What the controls over the ground cover, in client pixels, for the map to keep its markers off. */
  function covered(): Rect[] {
    return rectsOf([...(titleBar?.children ?? []), modesBox, optionsBox, switchesBox, zoomBox, dockBox, creditBox]);
  }

  /** What the page draws over the sky, in client pixels, for the sky to keep its markers off. */
  function overSky(): Rect[] {
    return rectsOf([railBox, modesBox, downBox, optionsBox, captionBox, legendBox, zoomBox, dockBox, hintBox]);
  }

  /** The client rectangles of the elements that show now. */
  function rectsOf(elements: readonly (Element | undefined)[]): Rect[] {
    return elements.flatMap((el) => {
      if (!el?.checkVisibility({ visibilityProperty: true })) return [];
      const r = el.getBoundingClientRect();
      return r.width && r.height ? [{ x: r.x, y: r.y, w: r.width, h: r.height }] : [];
    });
  }

  function groundOf(mod: Lazy, index: number): Ground | null {
    if (!built.has(index)) {
      const people = model.constellations[index]!.members.map((id) => family.get(id)!);
      built.set(index, mod.buildGround(people, model.places[index]!, manifest.family.regions ?? []));
    }
    return built.get(index)!;
  }

  async function loadGround(): Promise<void> {
    lazy ??= await import('../ground/index.js');
    await tick();
  }

  /** Starts fetching the ground and its coastlines when someone reaches for the way down, so the fall need not wait. */
  function prefetch(): void {
    loadGround()
      .then(() => lazy?.loadLand())
      .catch(() => {});
  }

  /** The stars of this constellation that have a place, where they stand in the sky now. */
  function falling(): FallingStar[] {
    if (!sky || !ground) return [];
    const out: FallingStar[] = [];
    for (const [id, path] of ground.paths) {
      const p = family.get(id)!;
      const { x, y } = sky.whereIs(at(id));
      if (x < -60 || y < -60 || x > width + 60 || y > height + 60) continue;
      const level = p.living ? LIVING_LEVEL : Math.max(0, Math.min(4, Math.round(p.light)));
      out.push({ x, y, place: path[0]!, color: p.living ? LIVING_COLOR : LIGHT_COLORS[level]!, level });
    }
    return out;
  }

  /** Opens on the ground, as a link asked, with no fall. */
  async function openOnGround(): Promise<void> {
    try {
      await loadGround();
    } catch (error) {
      view = 'sky';
      lift = 0;
      sky?.pause(false);
      throw error;
    }
    const gv = groundView;
    if (!gv || !ground) return;
    gv.setGround(ground);
    if (placeAsked && ground.byId.has(placeAsked)) place = placeAsked;
    await tick();
    gv.setInsets(insets);
    const path = selected ? ground.paths.get(selected) : undefined;
    if (path) gv.showPlaces(path, true);
    else if (place) gv.showPlace(place, true);
    gv.pause(false);
  }

  /** Goes down to the ground, then `then` chooses what it shows before the map rises: by default the chosen person's path and story, or else the ground's home, with no place chosen. */
  async function goDown(then?: (gv: GroundView) => void): Promise<void> {
    if (moving || onGround || !mapIds.size || flying) return;
    moving = true;
    try {
      await loadGround();
    } catch (error) {
      moving = false;
      throw error;
    }
    // The fall waits for the coastlines; if they fail, the ground says so and the places stand on open sea.
    await lazy?.loadLand().catch(() => {});
    hovered = null;
    drawer = false;
    finding = false;
    if (!then) {
      place = null;
      closedFor = null;
    }
    view = 'ground';
    await tick();
    const gv = groundView;
    if (!gv || !ground) {
      moving = false;
      return;
    }
    gv.setInsets(insets);
    gv.setGround(ground);
    gv.pause(false);
    if (then) then(gv);
    else if (selected && ground.paths.has(selected)) gv.showPlaces(ground.paths.get(selected)!, true);
    else gv.showHome(true);
    await tick();
    announcement = `${GROUND_WORDS.down}.`;
    gv.descend(falling(), () => {
      moving = false;
      sky?.pause(true);
    });
  }

  function goUp(): void {
    const gv = groundView;
    if (moving || !onGround || !gv) return;
    moving = true;
    drawer = false;
    finding = false;
    sky?.pause(false);
    const stars = falling();
    view = 'sky';
    announcement = `${GROUND_WORDS.up}.`;
    gv.ascend(stars, () => {
      moving = false;
      gv.pause(true);
    });
  }

  /** Chooses a place and flies to its level, going down first from the sky. A link followed moves the focus to the place's panel. */
  function visitPlace(id: string, followed = false): void {
    if (!mapIds.has(id) || moving) return;
    drawer = false;
    const show = (gv: GroundView, instant: boolean) => {
      chooseOnGround(pickPlace(id));
      afterLayout(() => {
        gv.showPlace(id, instant);
        if (followed) placePanel?.focusHeading();
      });
    };
    if (onGround && groundView) show(groundView, false);
    else void goDown((gv) => show(gv, true));
  }

  /** Runs once the panels have settled and the ground knows the room they leave. */
  function afterLayout(then: () => void): void {
    void tick().then(() => {
      groundView?.setInsets(insets);
      then();
    });
  }

  function framePath(id: string): void {
    afterLayout(() => {
      const path = ground?.paths.get(id);
      if (path) groundView?.showPlaces(path);
    });
  }

  /** Turns old maps on with one of them drawn on top, and flies to the whole of it. */
  function showOldMap(key: string): void {
    oldMaps = true;
    pickedMap = key;
    drawer = false;
    afterLayout(() => groundView?.showMap(key));
  }

  function chooseOnGround(next: GroundChoice): void {
    place = next.place;
    selected = next.person;
    closedFor = null;
    hovered = null;
  }

  function onMapChoose(id: string | null): void {
    if (id) {
      chooseOnGround(pickPlace(id));
      drawer = false;
    } else if (showing === 'person') closePanel();
    else if (place) place = null;
    else if (selected) choose(null);
  }

  /** Moves to another constellation's ground, or up to its sky when it has none. */
  function landOn(to: number, id: string | null): void {
    const moved = to !== current;
    hovered = null;
    drawer = false;
    current = to;
    place = null;
    if (!findFilter(model.filters[to]!, filterKey)) filterKey = null;
    selected = id;
    closedFor = null;
    if (moved) announcement = `Now in ${model.constellations[to]!.title}.`;
    const g = lazy ? groundOf(lazy, to) : null;
    if (!g) {
      goUp();
      return;
    }
    groundView?.setGround(g);
    if (id) {
      framePath(id);
      queueMicrotask(() => panel?.focusHeading());
    } else if (!seen(to)) splash = true;
  }

  $effect(() => {
    if (!person) return;
    const dates = person.living ? '' : lifespan(person);
    const line = untrack(() => relationLine(family, model.kinship, you, person));
    announcement = [arrived, person.name, dates, line].filter(Boolean).join('. ');
    arrived = '';
  });

  function seen(index: number): boolean {
    if (!many) return memory.seen === true;
    return (recall(manifest.family.title, manifest.generated).seenIn ?? []).includes(model.constellations[index]!.id);
  }

  function choose(id: string | null, fromKeyboard = false): void {
    selected = id;
    closedFor = null;
    hovered = null;
    drawer = false;
    if (id && onGround) framePath(id);
    if (id && fromKeyboard) queueMicrotask(() => panel?.focusHeading());
  }

  /** Hides the person's panel. In the sky they stay chosen and the camera stays; on the ground they are let go and the place their story covered comes back. */
  function closePanel(): void {
    hovered = null;
    if (!onGround) {
      closedFor = selected;
      return;
    }
    chooseOnGround(closeOnGround(groundChoice));
    if (place) afterLayout(() => placePanel?.focusHeading());
  }

  /** Selects someone, travelling to their constellation first when they are in another. */
  function go(id: string | null, fromKeyboard = false): void {
    if (id && model.systemOf(id) !== current) travel(model.systemOf(id), id);
    else choose(id, fromKeyboard);
  }

  function travel(to: number, id: string | null = null): void {
    if (onGround) {
      if (!moving) landOn(to, id);
      return;
    }
    if (!sky || flying) return;
    flying = true;
    hovered = null;
    drawer = false;
    if (to !== current) announcement = `Travelling to ${model.constellations[to]!.title}.`;
    sky.fly(to, id ? at(id) : -1, () => arrive(to, id));
  }

  function arrive(to: number, id: string | null): void {
    const moved = to !== current;
    const title = model.constellations[to]!.title;
    flying = false;
    current = to;
    if (moved) place = null;
    if (!findFilter(model.filters[to]!, filterKey)) filterKey = null;
    if (moved) arrived = `Now in ${title}`;
    selected = id;
    closedFor = null;
    if (id) {
      queueMicrotask(() => panel?.focusHeading());
      return;
    }
    if (moved) announcement = `Now in ${title}.`;
    arrived = '';
    if (!seen(to)) splash = true;
    else queueMicrotask(() => heading?.focus());
  }

  function closeSplash(): void {
    splash = false;
    if (!many) remember(manifest.family.title, manifest.generated, { seen: true });
    else rememberSeen(manifest.family.title, manifest.generated, constellation.id);
  }

  provideFollow((kind, id) => {
    switch (kind) {
      case 'person':
        return family.has(id)
          ? () => {
              if (splash) closeSplash();
              go(id, true);
            }
          : null;
      case 'place':
        return mapIds.has(id)
          ? () => {
              if (splash) closeSplash();
              visitPlace(id, true);
            }
          : null;
    }
  });

  function choosePerspective(id: string | null): void {
    chosen = id;
    remember(manifest.family.title, manifest.generated, { you: id ?? '' });
    if (id) go(id);
  }

  function crossing(index: number): void {
    const { a, b } = model.bridges[index]!;
    go(selected === a ? b : selected === b ? a : model.systemOf(a) === current ? b : a);
  }

  async function find(): Promise<void> {
    drawer = false;
    finding = true;
    await tick();
    search?.focus();
  }

  function typing(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));
  }

  const ARROWS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

  function onkeydown(e: KeyboardEvent): void {
    if (splash || flying || moving || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      const open = { drawer, finding, place: onGround && !!place, panel: showing === 'person', person: !!selected, filter: !!filterKey };
      switch (escapeFrom(open)) {
        case 'drawer':
          drawer = false;
          break;
        case 'finding':
          finding = false;
          break;
        case 'place':
          place = null;
          break;
        case 'panel':
          closePanel();
          break;
        case 'person':
          choose(null);
          break;
        case 'filter':
          filterKey = null;
          break;
        case null:
          break;
      }
      return;
    }
    if (typing(e.target)) return;
    if (e.key === '/') {
      e.preventDefault();
      find();
    } else if (selected && ARROWS[e.key]) {
      const next = walk(family, selected, ARROWS[e.key]!);
      e.preventDefault();
      if (next) go(next, true);
    } else if (e.key === '+' || e.key === '=') {
      zoomBy(1.25);
    } else if (e.key === '-' || e.key === '_') {
      zoomBy(0.8);
    }
  }

  function zoomBy(factor: number): void {
    if (onGround) groundView?.zoomBy(factor);
    else sky?.zoomBy(factor);
  }

  let findLabel = $derived(mapIds.size ? SEARCH_WORDS.withPlaces.label : SEARCH_WORDS.label);

  const elsewhere = (id: string) => {
    const s = model.systemOf(id);
    return s === current ? '' : model.constellations[s]!.title;
  };

  let tip = $derived.by(() => {
    if (!hovered || (hovered.id === selected && panelOpen)) return null;
    const p = family.get(hovered.id)!;
    const dates = p.living ? '' : lifespan(p);
    const line = [relationLine(family, model.kinship, you, p), dates].filter(Boolean).join(' · ');
    return { x: hovered.x, y: hovered.y, name: p.name, line, tagline: p.living ? '' : (p.tagline ?? '') };
  });
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} {onkeydown} />

<SkyCanvas
  scene={model.scene}
  positions={layout.positions}
  {lift}
  onready={(s) => {
    sky = s;
    s.keepClear(overSky);
    if (onGround) s.pause(true);
  }}
  onselect={(i) => go(i >= 0 ? layout.ids[i]! : null)}
  onhover={(i, x, y) => (hovered = i >= 0 ? { id: layout.ids[i]!, x, y } : null)}
  onbridge={crossing}
  onsystem={(i) => travel(i)}
/>

{#if GroundCanvas}
  <GroundCanvas
    visible={onGround || moving}
    onready={(v) => {
      groundView = v;
      v.keepClear(covered);
    }}
    onchoose={onMapChoose}
    onvisit={visitPlace}
    onlift={(amount) => (lift = amount)}
    oncredits={(list) => (credits = list)}
    onoldmaps={(drawn, choices) => ((mapsDrawn = drawn), (mapChoices = choices))}
    onpickmap={showOldMap}
  />
{/if}

<header bind:this={railBox} class="rail" class:hidden={!!showing && !compact && !onGround} class:slim={!!showing && !compact && onGround} class:drawer>
  {#if !(compact && finding)}
    <div class="title" bind:this={titleBar}>
      <div class="heading">
        <button type="button" class="about" title="About this sky" onclick={() => ((splash = true), (drawer = false))}>
          <h1 tabindex="-1" bind:this={heading}>{constellation.title}{#if compact}<span class="chevron" aria-hidden="true"></span>{/if}</h1>
          {#if constellation.subtitle && !(onGround && place)}<p>{constellation.subtitle}</p>{/if}
        </button>
        {#if onGround && place && ground && Trail}
          <Trail {ground} {place} onall={() => groundView?.showAll()} onbox={(box) => groundView?.showBox(box)} onplace={visitPlace} />
        {/if}
      </div>
      {#if drawer}
        <button type="button" class="round" aria-label="Close" title="Close" onclick={() => (drawer = false)}>×</button>
      {/if}
    </div>
  {/if}
  {#if !compact || finding}
    <div class="find">
      <Search
        bind:this={search}
        {family}
        search={model.search}
        {current}
        titles={model.constellations.map((c) => c.title)}
        systemOf={model.systemOf}
        bridges={model.bridges}
        {elsewhere}
        places={mapIds}
        onpick={(id) => {
          finding = false;
          go(id, true);
        }}
        onplace={(id) => {
          finding = false;
          visitPlace(id, true);
        }}
      />
      {#if compact}
        <button type="button" class="round" aria-label="Close search" title="Close" onclick={() => (finding = false)}>×</button>
      {/if}
    </div>
  {/if}
  <div class="explore" id="explore">
    {#if onGround && ground && GroundExplore}
      <GroundExplore
        {ground}
        {family}
        onbox={(box) => {
          drawer = false;
          groundView?.showBox(box);
        }}
        onplace={visitPlace}
        onpick={(id) => go(id, true)}
      />
    {:else}
      <Explore
        {family}
        {layout}
        groups={filters}
        start={constellation.start}
        active={filter}
        onfilter={(key) => {
          filterKey = key;
          if (selected && !afterGroup(key, selected)) choose(null);
          if (compact && key) drawer = false;
          const picked = findFilter(filters, key);
          if (picked && !flying) sky?.frameStars(indices(picked.ids));
        }}
        onpick={(id) => go(id, true)}
      />
    {/if}
    {#if compact}
      <div class="drawer-options">
        <Options
          {family}
          members={constellation.members}
          anchor={constellation.anchor}
          {you}
          onyou={choosePerspective}
          bind:names
          bind:hue
          {onGround}
          bind:web
          {hasStreets}
          bind:streets
        >
          {#if OldMaps && hasOldMaps}<OldMaps bind:on={oldMaps} bind:strength={mapStrength} bind:picked={pickedMap} choices={mapChoices} />{/if}
          {#if Kinds && kinds.length > 1}<Kinds {kinds} bind:hidden={hiddenKinds} inline />{/if}
        </Options>
      </div>
    {/if}
  </div>
</header>

{#snippet chevron(up: boolean, short = false)}
  <button
    type="button"
    class="chevron-button"
    class:up
    aria-label={short ? GROUND_WORDS.down : undefined}
    onclick={up ? goUp : () => goDown()}
    onpointerenter={up ? undefined : prefetch}
    onpointerdown={up ? undefined : prefetch}
    onfocus={up ? undefined : prefetch}
  >
    {#if up}<svg viewBox="0 0 24 12" aria-hidden="true"><path d="M4 10 12 3l8 7" /></svg>{/if}
    <span>{up ? GROUND_WORDS.up : short ? GROUND_WORDS.downShort : GROUND_WORDS.down}</span>
    {#if !up}<svg viewBox="0 0 24 12" aria-hidden="true"><path d="M4 2l8 7 8-7" /></svg>{/if}
  </button>
{/snippet}

{#if !compact}
  <div class="modes" class:shifted={!!showing && !sheet} bind:this={modesBox}>
    {#if onGround}
      {@render chevron(true)}
    {:else}
      <nav aria-label="Layout">
        <Modes bind:mode />
      </nav>
    {/if}
  </div>
  {#if !onGround && mapIds.size}
    <div class="down" bind:this={downBox} class:shifted={panelOpen && !sheet} class:raised={!panelOpen}>{@render chevron(false)}</div>
  {/if}
{:else if !(showing && sheet) && !drawer}
  <div class="dock" bind:this={dockBox} style:right="calc({showing ? Math.min(440, width) + 14 : 14}px + var(--safe-right))">
    <button type="button" class="round" aria-label={findLabel} title={findLabel} onclick={find}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg>
    </button>
    <button type="button" class="round" aria-label="Explore" title="Explore" aria-expanded={drawer} aria-controls="explore" onclick={() => ((finding = false), (drawer = true))}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>
      {#if filter && !onGround}<span class="dot" aria-hidden="true"></span>{/if}
    </button>
    {#if onGround}
      <div class="gap">{@render chevron(true)}</div>
    {:else}
      <div class="gap">{#if mapIds.size}{@render chevron(false, true)}{/if}</div>
      <nav aria-label="Layout">
        <Modes bind:mode short />
      </nav>
    {/if}
  </div>
{/if}

{#if !compact}
  <div class="options" class:hidden={!!showing && !onGround} class:shifted={!!showing && onGround} bind:this={optionsBox}>
    <Options
      {family}
      members={constellation.members}
      anchor={constellation.anchor}
      {you}
      onyou={choosePerspective}
      bind:names
      bind:hue
      {onGround}
      looking={!showing}
      bind:web
      {hasStreets}
      bind:streets
    >
      {#if OldMaps && hasOldMaps}<OldMaps bind:on={oldMaps} bind:strength={mapStrength} bind:picked={pickedMap} choices={mapChoices} />{/if}
      {#if Kinds && kinds.length > 1}<Kinds {kinds} bind:hidden={hiddenKinds} />{/if}
    </Options>
  </div>
{:else if onGround && showing && sheet}
  <div class="switches" bind:this={switchesBox} style:bottom="calc({insets.bottom + (creditLines.length ? 12 + 15 * creditLines.length : 8)}px + var(--safe-bottom))">
    <Options
      {family}
      members={constellation.members}
      anchor={constellation.anchor}
      {you}
      onyou={choosePerspective}
      bind:names
      bind:hue
      onGround
      looking={false}
      bind:web
      {hasStreets}
      bind:streets
    >
      {#if OldMaps && hasOldMaps}<OldMaps bind:on={oldMaps} bind:strength={mapStrength} bind:picked={pickedMap} choices={mapChoices} slim />{/if}
    </Options>
  </div>
{/if}

{#if !onGround && !(panelOpen && sheet)}
  <Caption where={shownPlace?.name ?? ''} {when} lift={compact ? DOCK : 0} bind:box={captionBox} />
{/if}

{#if legendShown}
  <Legend {hue} {cared} bind:height={legendHeight} bind:box={legendBox} />
{/if}

{#if !(showing && sheet)}
  <div class="zoom" bind:this={zoomBox} style:bottom="calc({zoomLift}px + var(--safe-bottom))" style:right="calc({showing ? Math.min(440, width) + 16 : 16}px + var(--safe-right))">
    <button type="button" aria-label="Zoom in" title="Zoom in" onclick={() => zoomBy(1.5)}>+</button>
    <button type="button" aria-label="Zoom out" title="Zoom out" onclick={() => zoomBy(1 / 1.5)}>−</button>
  </div>
{/if}

{#if creditLines.length}
  <div
    class="credit"
    bind:this={creditBox}
    class:compact
    style:bottom="calc({showing && sheet ? insets.bottom + 6 : compact ? 74 : 6}px + var(--safe-bottom))"
    style:right={compact ? undefined : `calc(${showing && !sheet ? Math.min(440, width) + 16 : 16}px + var(--safe-right))`}
    style:max-width={compact ? undefined : `calc(100vw - ${showing && !sheet ? Math.min(440, width) + 200 : 200}px)`}
  >
    {#each creditLines as line, i (i)}<p title={line}>{line}</p>{/each}
  </div>
{/if}

{#if tip && !onGround}
  <Tooltip {...tip} />
{/if}

{#if showing === 'person' && person}
  {#key person.id}
    <Panel
      bind:this={panel}
      {model}
      {person}
      {you}
      {onGround}
      reachable={(id) => mapIds.has(id)}
      onpick={(id) => go(id, true)}
      onplace={(id) => visitPlace(id, true)}
      onclose={closePanel}
    />
  {/key}
{:else if showing === 'place' && place && ground && PlacePanel}
  {@const here = place}
  {#key here}
    <PlacePanel
      bind:this={placePanel}
      {model}
      {ground}
      id={here}
      onpick={(id) => go(id, true)}
      onplace={visitPlace}
      onfly={() => groundView?.showPlace(here)}
      onmap={showOldMap}
      onclose={() => (place = null)}
    />
  {/key}
{/if}

{#if !showing && !compact && !(oldMaps && mapsDrawn.length)}
  <p class="hint" aria-hidden="true" bind:this={hintBox}>{onGround ? GROUND_WORDS.hint : 'drag to pan · scroll to zoom · click a star · / to search'}</p>
{/if}

<div class="visually-hidden" aria-live="polite" aria-atomic="true">{announcement}</div>

{#if splash}
  <Splash
    {model}
    {site}
    {current}
    onclose={closeSplash}
    onpick={(id) => {
      closeSplash();
      go(id, true);
    }}
    ontravel={(i) => {
      closeSplash();
      travel(i);
    }}
  />
{/if}

<style>
  .rail {
    position: fixed;
    left: calc(26px + var(--safe-left));
    top: calc(20px + var(--safe-top));
    width: 240px;
    max-height: calc(100vh - 170px);
    display: flex;
    flex-direction: column;
    gap: 14px;
    transition: opacity var(--quick);
    z-index: 4;
  }
  .rail.hidden {
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
  }
  .rail.slim .find,
  .rail.slim .explore {
    display: none;
  }
  .about {
    display: block;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    text-align: inherit;
    cursor: pointer;
  }
  .about:hover h1,
  .about:focus-visible h1 {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 6px;
  }
  .title h1 {
    outline: none;
    margin: 0;
    font-weight: 400;
    font-size: 21px;
    letter-spacing: 0.32em;
    text-transform: uppercase;
    text-shadow: 0 0 12px #000;
  }
  .heading :global(.trail) {
    margin-top: 8px;
  }
  .title p {
    margin: 5px 0 0;
    font-style: italic;
    color: var(--dim);
    font-size: 13.5px;
  }
  .find {
    display: flex;
    gap: 8px;
  }
  .find :global(.search) {
    flex: 1;
  }
  .explore {
    overflow-y: auto;
    min-height: 0;
    padding-right: 4px;
  }
  .round {
    position: relative;
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 1px solid var(--rule);
    border-radius: 50%;
    background: rgba(8, 10, 18, 0.66);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-family: var(--sans);
    font-size: 20px;
    line-height: 1;
    color: var(--dim);
    cursor: pointer;
  }
  .round:hover,
  .round:focus-visible {
    color: var(--ink);
  }
  .round svg {
    width: 19px;
    height: 19px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }
  .dot {
    position: absolute;
    top: 7px;
    right: 7px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--gold);
  }
  .dock {
    position: fixed;
    left: calc(14px + var(--safe-left));
    bottom: calc(26px + var(--safe-bottom));
    display: flex;
    align-items: center;
    gap: 8px;
    z-index: 4;
  }
  .gap {
    flex: 1;
    min-width: 0;
    display: flex;
    justify-content: center;
  }
  .gap .chevron-button {
    padding: 0 2px;
    font-size: 9.5px;
    letter-spacing: 0.1em;
    line-height: 1.25;
    white-space: nowrap;
  }
  .chevron-button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 4px 12px;
    border: 0;
    background: none;
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--dim);
    text-shadow: 0 0 8px #000;
  }
  .chevron-button:hover,
  .chevron-button:focus-visible {
    color: var(--gold);
  }
  .chevron-button svg {
    width: 22px;
    height: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .down {
    position: fixed;
    left: 50%;
    bottom: calc(10px + var(--safe-bottom));
    transform: translateX(-50%);
    transition: left var(--slow) var(--ease);
    z-index: 4;
  }
  .down.raised {
    bottom: calc(26px + var(--safe-bottom));
  }
  .down.shifted {
    left: calc(50% - 220px);
  }
  .chevron {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 4px;
    border-right: 1.5px solid var(--dim);
    border-bottom: 1.5px solid var(--dim);
    transform: translateY(-4px) rotate(45deg);
  }
  .drawer-options {
    margin-top: 16px;
  }
  .modes {
    position: fixed;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    left: 50%;
    top: calc(22px + var(--safe-top));
    transform: translateX(-50%);
    transition: left var(--slow) var(--ease);
    z-index: 4;
  }
  .modes.shifted {
    left: calc(50% - 220px);
  }
  .options {
    position: fixed;
    right: calc(22px + var(--safe-right));
    top: calc(22px + var(--safe-top));
    max-width: calc(50vw - 260px);
    display: flex;
    justify-content: flex-end;
    transition:
      opacity var(--quick),
      right var(--slow) var(--ease);
    z-index: 4;
  }
  .options.shifted {
    right: calc(462px + var(--safe-right));
    max-width: calc(50vw - 300px);
  }
  .options.shifted :global(.options) {
    justify-content: flex-end;
  }
  .switches {
    position: fixed;
    right: calc(14px + var(--safe-right));
    max-width: calc(100vw - 28px);
    z-index: 4;
  }
  .switches :global(.options) {
    gap: 6px;
  }
  .switches :global(button) {
    padding: 6px 8px;
    letter-spacing: 0.04em;
  }
  .zoom {
    position: fixed;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: rgba(8, 10, 18, 0.6);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    overflow: hidden;
    z-index: 3;
  }
  .zoom button {
    width: 36px;
    height: 36px;
    border: 0;
    background: none;
    font-family: var(--sans);
    font-size: 19px;
    line-height: 1;
    color: var(--dim);
    cursor: pointer;
  }
  .zoom button + button {
    border-top: 1px solid var(--rule);
  }
  .zoom button:hover,
  .zoom button:focus-visible {
    color: var(--ink);
    background: rgba(255, 255, 255, 0.06);
  }
  .credit {
    position: fixed;
    max-width: calc(100vw - 180px);
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.04em;
    color: var(--faint);
    text-shadow: 0 0 4px #000;
    z-index: 3;
  }
  .credit p {
    max-width: 100%;
    margin: 0;
    padding: 0 5px;
    border-radius: 3px;
    background: rgba(6, 8, 15, 0.55);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .credit.compact {
    left: calc(14px + var(--safe-left));
    max-width: calc(100vw - 100px);
    align-items: flex-start;
  }
  .options.hidden {
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
  }
  .hint {
    position: fixed;
    left: 50%;
    bottom: calc(8px + var(--safe-bottom));
    transform: translateX(-50%);
    margin: 0;
    font-family: var(--sans);
    font-size: 10px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--faint);
    pointer-events: none;
    text-shadow: 0 0 4px #000;
    z-index: 2;
  }
  @media (max-width: 1320px) {
    .modes {
      left: 42%;
    }
  }
  @media (max-width: 899px), (max-height: 499px) {
    .rail {
      left: calc(14px + var(--safe-left));
      right: calc(14px + var(--safe-right));
      top: calc(12px + var(--safe-top));
      width: auto;
      max-height: none;
      gap: 10px;
    }
    .title h1 {
      font-size: 16px;
    }
    .title p {
      font-size: 12.5px;
    }
    .explore {
      display: none;
    }
    .rail.drawer {
      bottom: 0;
      padding-bottom: calc(16px + var(--safe-bottom));
      z-index: 12;
    }
    .rail.drawer::before {
      content: '';
      position: fixed;
      inset: 0;
      z-index: -1;
      background: rgba(6, 8, 15, 0.985);
    }
    .rail.drawer .explore {
      display: block;
      flex: 1;
    }
    .title {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
  }
  @media (max-width: 360px) {
    .dock {
      gap: 6px;
    }
    .dock .round {
      width: 36px;
      height: 36px;
    }
  }
</style>
