/**
 * Clicker: count every click/tap on a page, and how many landed on target.
 *
 * A "click" here is the browser's `click` event, which fires for mouse clicks,
 * touch taps and keyboard activation alike, and does not fire for scrolls or
 * drags. One listener on the root (capture phase) sees them all.
 */

/** A CSS selector, a specific element, or a predicate run against the clicked element and its ancestors. */
export type TargetSpec = string | Element | ((el: Element) => boolean);

export interface ClickerOptions {
  /**
   * What counts as "on target". A click anywhere inside a matching element is a hit.
   * - omitted: elements with a `data-clicker-target` attribute (its value is the group name)
   * - a selector / element / predicate, or an array of them
   * - a record of `{ groupName: spec }` to get named per-group counts
   */
  targets?: TargetSpec | TargetSpec[] | Record<string, TargetSpec>;
  /** Where to listen. Defaults to `document`. */
  root?: Document | HTMLElement;
  /** Where counts persist. Defaults to `localStorage`; pass `false` for in-memory only. */
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | false | null;
  /** Storage key. Use a different key per site/game. Defaults to `"clicker"`. */
  storageKey?: string;
  /** Ignore script-generated clicks (`el.click()`, `dispatchEvent`). Defaults to `true`. */
  trustedOnly?: boolean;
}

export interface ClickerCounts {
  /** Every click/tap so far. */
  total: number;
  /** Clicks that landed on a target. */
  hits: number;
  /** Clicks that landed elsewhere (`total - hits`). */
  misses: number;
  /** Hits per target group. */
  byTarget: Record<string, number>;
}

export interface ClickerEvent {
  counts: ClickerCounts;
  /** Whether this click landed on a target. */
  hit: boolean;
  /** Target group name, or `null` on a miss. */
  target: string | null;
  /** The matched target element, or `null` on a miss. */
  element: Element | null;
  /** The original DOM event. */
  event: Event;
}

export interface ClickerEventMap {
  /** Every counted click. */
  click: ClickerEvent;
  /** A click on a target. */
  hit: ClickerEvent;
  /** A click off target. */
  miss: ClickerEvent;
  /** Counts changed for any reason: a click, a reset, or another tab. */
  change: ClickerCounts;
}

export interface Clicker {
  readonly total: number;
  readonly hits: number;
  readonly misses: number;
  /** `hits / total`, or 0 before the first click. */
  readonly accuracy: number;
  /** A snapshot of all counts. */
  readonly counts: ClickerCounts;
  /** Subscribe; returns an unsubscribe function. */
  on<K extends keyof ClickerEventMap>(type: K, listener: (payload: ClickerEventMap[K]) => void): () => void;
  /** Add a target group after creation. */
  addTarget(name: string, spec: TargetSpec): void;
  /** Remove a target group. Its past hits stay counted. */
  removeTarget(name: string): void;
  /** Stop counting without removing the listener. */
  pause(): void;
  resume(): void;
  /** Zero all counts (and the stored copy). */
  reset(): void;
  /** Remove all listeners. Stored counts are kept. */
  destroy(): void;
}

const DEFAULT_ATTR = "data-clicker-target";
const DEFAULT_GROUP = "default";
const STATE_VERSION = 1;

interface State {
  total: number;
  hits: number;
  byTarget: Record<string, number>;
}

type Matcher = (el: Element, root: Document | HTMLElement) => { element: Element; name: string } | null;

function emptyState(): State {
  return { total: 0, hits: 0, byTarget: {} };
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function parseState(raw: string | null): State {
  if (!raw) return emptyState();
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || data.v !== STATE_VERSION) return emptyState();
    const byTarget: Record<string, number> = {};
    if (data.byTarget && typeof data.byTarget === "object") {
      for (const key of Object.keys(data.byTarget)) byTarget[key] = toCount(data.byTarget[key]);
    }
    const total = toCount(data.total);
    return { total, hits: Math.min(toCount(data.hits), total), byTarget };
  } catch {
    return emptyState();
  }
}

function makeMatcher(name: string, spec: TargetSpec): Matcher {
  if (typeof spec === "string") {
    return (el, root) => {
      const found = el.closest(spec);
      return found && root.contains(found) ? { element: found, name } : null;
    };
  }
  if (typeof spec === "function") {
    return (el, root) => {
      for (let node: Element | null = el; node && root.contains(node); node = node.parentElement) {
        if (spec(node)) return { element: node, name };
      }
      return null;
    };
  }
  return (el) => (spec.contains(el) ? { element: spec, name } : null);
}

/** Default: any element carrying `data-clicker-target`; the attribute value names the group. */
const attributeMatcher: Matcher = (el, root) => {
  const found = el.closest(`[${DEFAULT_ATTR}]`);
  if (!found || !root.contains(found)) return null;
  return { element: found, name: found.getAttribute(DEFAULT_ATTR) || DEFAULT_GROUP };
};

function isSpec(value: unknown): value is TargetSpec {
  return typeof value === "string" || typeof value === "function" || (typeof Element !== "undefined" && value instanceof Element);
}

function buildMatchers(targets: ClickerOptions["targets"]): Map<string, Matcher> {
  const matchers = new Map<string, Matcher>();
  if (targets === undefined) {
    matchers.set(DEFAULT_ATTR, attributeMatcher);
  } else if (isSpec(targets)) {
    matchers.set(typeof targets === "string" ? targets : DEFAULT_GROUP, makeMatcher(typeof targets === "string" ? targets : DEFAULT_GROUP, targets));
  } else if (Array.isArray(targets)) {
    targets.forEach((spec, i) => {
      const name = typeof spec === "string" ? spec : `target-${i}`;
      matchers.set(name, makeMatcher(name, spec));
    });
  } else {
    for (const name of Object.keys(targets)) matchers.set(name, makeMatcher(name, targets[name]));
  }
  return matchers;
}

function defaultStorage(): ClickerOptions["storage"] {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null; // storage blocked (private mode, sandboxed iframe)
  }
}

export function createClicker(options: ClickerOptions = {}): Clicker {
  const root = options.root ?? document;
  const storage = options.storage === undefined ? defaultStorage() : options.storage || null;
  const storageKey = options.storageKey ?? "clicker";
  const trustedOnly = options.trustedOnly ?? true;
  const matchers = buildMatchers(options.targets);
  const listeners: { [K in keyof ClickerEventMap]: Set<(payload: ClickerEventMap[K]) => void> } = {
    click: new Set(),
    hit: new Set(),
    miss: new Set(),
    change: new Set(),
  };

  let state = load();
  let paused = false;

  function load(): State {
    if (!storage) return emptyState();
    try {
      return parseState(storage.getItem(storageKey));
    } catch {
      return emptyState();
    }
  }

  function save(): void {
    if (!storage) return;
    try {
      storage.setItem(storageKey, JSON.stringify({ v: STATE_VERSION, ...state }));
    } catch {
      // quota exceeded or storage blocked: keep counting in memory
    }
  }

  function snapshot(): ClickerCounts {
    return { total: state.total, hits: state.hits, misses: state.total - state.hits, byTarget: { ...state.byTarget } };
  }

  function emit<K extends keyof ClickerEventMap>(type: K, payload: ClickerEventMap[K]): void {
    listeners[type].forEach((listener) => {
      try {
        listener(payload);
      } catch (error) {
        // a broken listener must not break the page's own click handling
        setTimeout(() => {
          throw error;
        });
      }
    });
  }

  function onClick(event: Event): void {
    if (paused || (trustedOnly && !event.isTrusted)) return;
    const raw = event.target as Node | null;
    const el = raw instanceof Element ? raw : (raw?.parentElement ?? null);

    let match: { element: Element; name: string } | null = null;
    if (el) {
      for (const matcher of matchers.values()) {
        match = matcher(el, root);
        if (match) break;
      }
    }

    state.total += 1;
    if (match) {
      state.hits += 1;
      state.byTarget[match.name] = (state.byTarget[match.name] ?? 0) + 1;
    }
    save();

    const counts = snapshot();
    const payload: ClickerEvent = { counts, hit: !!match, target: match?.name ?? null, element: match?.element ?? null, event };
    emit("click", payload);
    emit(match ? "hit" : "miss", payload);
    emit("change", counts);
  }

  // Another tab on the same site changed the counts: adopt them.
  function onStorage(event: StorageEvent): void {
    if (event.key !== null && event.key !== storageKey) return;
    state = load();
    emit("change", snapshot());
  }

  root.addEventListener("click", onClick, true);
  const win = typeof window !== "undefined" ? window : null;
  if (storage && win) win.addEventListener("storage", onStorage);

  return {
    get total() {
      return state.total;
    },
    get hits() {
      return state.hits;
    },
    get misses() {
      return state.total - state.hits;
    },
    get accuracy() {
      return state.total === 0 ? 0 : state.hits / state.total;
    },
    get counts() {
      return snapshot();
    },
    on(type, listener) {
      listeners[type].add(listener);
      return () => {
        listeners[type].delete(listener);
      };
    },
    addTarget(name, spec) {
      matchers.set(name, makeMatcher(name, spec));
    },
    removeTarget(name) {
      matchers.delete(name);
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    reset() {
      state = emptyState();
      save();
      emit("change", snapshot());
    },
    destroy() {
      root.removeEventListener("click", onClick, true);
      if (storage && win) win.removeEventListener("storage", onStorage);
      (Object.keys(listeners) as (keyof ClickerEventMap)[]).forEach((type) => listeners[type].clear());
    },
  };
}
