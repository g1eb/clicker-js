// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClicker } from "../src/index";

// jsdom clicks are script-generated, so tests opt out of trustedOnly.
const opts = { trustedOnly: false } as const;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = `
    <header id="header"><button id="menu">Menu</button></header>
    <main>
      <div class="tile" id="t1" data-clicker-target="tile"><span id="inner">Paris</span></div>
      <div class="tile" id="t2" data-clicker-target="tile">Rome</div>
      <div id="bonus" data-clicker-target>Bonus</div>
    </main>`;
});

const click = (id: string) => document.getElementById(id)!.click();

describe("createClicker", () => {
  it("counts every click and separates hits from misses", () => {
    const c = createClicker({ ...opts, targets: ".tile" });
    click("t1");
    click("inner"); // inside a tile still counts as a hit
    click("menu");
    click("header");
    expect(c.total).toBe(4);
    expect(c.hits).toBe(2);
    expect(c.misses).toBe(2);
    expect(c.accuracy).toBe(0.5);
    c.destroy();
  });

  it("uses data-clicker-target by default, grouped by attribute value", () => {
    const c = createClicker(opts);
    click("t1");
    click("t2");
    click("bonus");
    click("menu");
    expect(c.counts).toEqual({ total: 4, hits: 3, misses: 1, byTarget: { tile: 2, default: 1 } });
    c.destroy();
  });

  it("supports named groups, elements and predicates", () => {
    const c = createClicker({
      ...opts,
      targets: { tiles: ".tile", menu: document.getElementById("menu")!, bonus: (el) => el.id === "bonus" },
    });
    click("inner");
    click("menu");
    click("bonus");
    click("header");
    expect(c.counts.byTarget).toEqual({ tiles: 1, menu: 1, bonus: 1 });
    expect(c.misses).toBe(1);
    c.destroy();
  });

  it("still counts when the page stops propagation", () => {
    document.getElementById("t1")!.addEventListener("click", (e) => e.stopPropagation());
    const c = createClicker({ ...opts, targets: ".tile" });
    click("inner");
    expect(c.hits).toBe(1);
    c.destroy();
  });

  it("emits click, hit, miss and change", () => {
    const c = createClicker({ ...opts, targets: { tiles: ".tile" } });
    const hit = vi.fn();
    const miss = vi.fn();
    const any = vi.fn();
    const change = vi.fn();
    c.on("hit", hit);
    c.on("miss", miss);
    c.on("click", any);
    const off = c.on("change", change);
    click("inner");
    click("menu");
    expect(any).toHaveBeenCalledTimes(2);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0][0]).toMatchObject({ hit: true, target: "tiles", element: document.getElementById("t1") });
    expect(miss.mock.calls[0][0]).toMatchObject({ hit: false, target: null, element: null });
    off();
    click("menu");
    expect(change).toHaveBeenCalledTimes(2);
    c.destroy();
  });

  it("persists across instances and resets", () => {
    const a = createClicker({ ...opts, targets: ".tile" });
    click("t1");
    click("menu");
    a.destroy();
    const b = createClicker({ ...opts, targets: ".tile" });
    expect(b.counts).toMatchObject({ total: 2, hits: 1 });
    b.reset();
    expect(b.total).toBe(0);
    b.destroy();
    const fresh = createClicker(opts);
    expect(fresh.total).toBe(0);
    fresh.destroy();
  });

  it("keeps separate counts per storageKey and none with storage: false", () => {
    const a = createClicker({ ...opts, storageKey: "wikitown" });
    click("t1");
    a.destroy();
    const b = createClicker({ ...opts, storageKey: "zen" });
    expect(b.total).toBe(0);
    b.destroy();
    const m = createClicker({ ...opts, storage: false });
    click("t1");
    m.destroy();
    expect(localStorage.getItem("clicker")).toBeNull();
  });

  it("survives corrupt stored data", () => {
    localStorage.setItem("clicker", "{not json");
    const c = createClicker(opts);
    expect(c.total).toBe(0);
    click("t1");
    expect(c.total).toBe(1);
    c.destroy();
  });

  it("ignores script-generated clicks by default", () => {
    const c = createClicker({ targets: ".tile" });
    click("t1");
    expect(c.total).toBe(0);
    c.destroy();
  });

  it("pause, resume, addTarget, removeTarget, destroy", () => {
    const c = createClicker({ ...opts, targets: ".tile" });
    c.pause();
    click("t1");
    expect(c.total).toBe(0);
    c.resume();
    c.addTarget("menu", "#menu");
    click("menu");
    expect(c.counts.byTarget).toEqual({ menu: 1 });
    c.removeTarget("menu");
    click("menu");
    expect(c.hits).toBe(1);
    expect(c.total).toBe(2);
    c.destroy();
    click("t1");
    expect(c.total).toBe(2);
  });

  it("adopts counts written by another tab", () => {
    const c = createClicker(opts);
    const change = vi.fn();
    c.on("change", change);
    localStorage.setItem("clicker", JSON.stringify({ v: 1, total: 10, hits: 4, byTarget: { tile: 4 } }));
    window.dispatchEvent(new StorageEvent("storage", { key: "clicker" }));
    expect(c.total).toBe(10);
    expect(change).toHaveBeenCalledWith({ total: 10, hits: 4, misses: 6, byTarget: { tile: 4 } });
    c.destroy();
  });
});
