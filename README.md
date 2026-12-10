# clicker-js

[![npm](https://img.shields.io/npm/v/clicker-js)](https://www.npmjs.com/package/clicker-js)
[![license](https://img.shields.io/npm/l/clicker-js)](./LICENSE)

[Live demo](https://g1eb.github.io/clicker-js/) · [npm](https://www.npmjs.com/package/clicker-js) · [GitHub](https://github.com/g1eb/clicker-js) · [Issues](https://github.com/g1eb/clicker-js/issues)

Count every click and tap a user makes on a page, and how many of them landed on target.

- One counter for the whole page: mouse clicks, touch taps and keyboard activation all count once.
- Mark what is "on target"; a click anywhere inside a target is a hit.
- Counts persist in `localStorage` and stay in sync across tabs.
- Vanilla JS/TS, zero dependencies, under 2 kB gzipped.

## Install

```sh
npm install clicker-js
```

Or with a script tag, from [unpkg](https://unpkg.com/clicker-js) or [jsDelivr](https://cdn.jsdelivr.net/npm/clicker-js):

```html
<script src="https://unpkg.com/clicker-js"></script>
<script>
  const clicker = Clicker.createClicker({ targets: ".target" });
</script>
```

## Use

```js
import { createClicker } from "clicker-js";

const clicker = createClicker({
  targets: ".target",      // clicks on or inside a .target are hits
  storageKey: "wikitown",  // one key per site or game
});

clicker.total;    // every click so far
clicker.hits;     // clicks on a target
clicker.misses;   // clicks on the header, buttons, background...
clicker.accuracy; // hits / total

clicker.on("hit", ({ counts }) => {
  wikiPoints.textContent = counts.hits;
});
```

### Marking targets in HTML

With no `targets` option, any element with a `data-clicker-target` attribute is a target. The attribute value names the group:

```html
<div data-clicker-target="card">Paris</div>
<button data-clicker-target="bonus">Daily bonus</button>
```

```js
const clicker = createClicker();
clicker.counts.byTarget; // { card: 12, bonus: 1 }
```

### Named groups in JS

```js
createClicker({
  targets: {
    card: ".card",                                 // CSS selector
    map: document.getElementById("map"),           // a specific element
    rare: (el) => el.dataset.rarity === "rare",    // predicate, checked up the ancestor chain
  },
});
```

If a click matches several groups, the first one listed wins; a click is never more than one hit.

## It only watches

Clicker counts clicks; it never changes them.

- It adds one `click` listener to the root and reads `event.target`. It never calls `preventDefault()`, `stopPropagation()` or `stopImmediatePropagation()`.
- Every click continues to its element exactly as it would without Clicker: your handlers run, links navigate, forms submit.
- It adds no listeners, attributes or styles to your targets, and does not touch the DOM at all.
- If one of your `on(...)` callbacks throws, the error is reported after the click has finished, so the page's own handlers still run.

## API

`createClicker(options?)` returns a clicker.

| Option | Default | |
|---|---|---|
| `targets` | `[data-clicker-target]` | Selector, element, predicate, an array of those, or `{ name: spec }` |
| `root` | `document` | Element to listen on |
| `storage` | `localStorage` | Any `getItem`/`setItem` object, or `false` for in-memory only |
| `storageKey` | `"clicker"` | Key the counts are stored under |
| `trustedOnly` | `true` | Ignore script-generated clicks (`el.click()`) |

| Member | |
|---|---|
| `total`, `hits`, `misses`, `accuracy` | Live numbers |
| `counts` | Snapshot: `{ total, hits, misses, byTarget }` |
| `on(type, fn)` | `"click"`, `"hit"`, `"miss"` (payload: `{ counts, hit, target, element, event }`) and `"change"` (payload: counts). Returns an unsubscribe function |
| `addTarget(name, spec)`, `removeTarget(name)` | Change targets at runtime |
| `pause()`, `resume()` | Stop and restart counting |
| `reset()` | Zero the counts, including the stored copy |
| `destroy()` | Remove listeners; stored counts are kept |

## Notes

- Clicker listens in the capture phase, so clicks still count when the page calls `stopPropagation()`.
- Scrolling and dragging do not count; only completed clicks and taps do.
- Counts live in the browser, so a user can edit them. Treat them as fun, not as proof, unless a server verifies them.

## License

MIT
