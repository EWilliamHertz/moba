/**
 * Floating combat text.
 *
 * The numbers live in a DOM layer above the canvas rather than as three.js
 * sprites: text is sharper at any pixel ratio, the colour/weight palette is
 * plain CSS, and a fixed pool of spans can be capped and recycled without
 * touching the scene graph. Damage is still read from the sim (see
 * SimEvent "combatText"), so bots, towers, minions and camps all report it.
 *
 * Nothing is allocated per hit beyond the event the sim already pushes: the
 * pool is built once and each span is re-labelled, re-positioned and its CSS
 * animation restarted.
 */

/** Must stay in step with CombatTextVariant in game/sim.ts, plus "crit". */
export type CombatTextTone =
  | "attack"
  | "ability"
  | "true"
  | "heal"
  | "shield"
  | "mana"
  | "crit";

interface PooledNode {
  el: HTMLSpanElement;
  /** performance.now() of the last spawn, for the round-robin recycle. */
  born: number;
}

/** Hits on the same unit within this window stack upward instead of overlapping. */
const STACK_WINDOW = 360;
/** Consecutive hits only need to clear four stacked lines. */
const MAX_STACK = 3;

function capacityForPointer(): number {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return 40;
  return window.matchMedia("(pointer: coarse)").matches ? 24 : 40;
}

export class CombatTextLayer {
  private nodes: PooledNode[] = [];
  private cursor = 0;
  private stacks = new Map<number, { count: number; at: number }>();
  private zIndex = 1;
  private enabled = true;

  constructor(host: HTMLElement) {
    const capacity = capacityForPointer();
    for (let i = 0; i < capacity; i++) {
      const el = document.createElement("span");
      el.className = "combat-text";
      el.setAttribute("aria-hidden", "true");
      // The base class is opacity 0; only a live spawn animates.
      el.addEventListener("animationend", () => el.classList.remove("live"));
      host.appendChild(el);
      this.nodes.push({ el, born: 0 });
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) return;
    for (const node of this.nodes) node.el.classList.remove("live");
    this.stacks.clear();
  }

  /**
   * Shows one number at a screen position. `text` already carries its prefix
   * ("+12" heal, "−9" shield) so the pool stays presentation-only.
   */
  spawn(
    unitId: number,
    text: string,
    tone: CombatTextTone,
    x: number,
    y: number,
    now = performance.now(),
    /** Extra classes: whose side is hit and whether a champion dealt it. */
    extra = "",
  ): void {
    if (!this.enabled || this.nodes.length === 0) return;

    // Newest on top: every spawn raises the layer order.
    const node = this.nodes[this.cursor];
    this.cursor = (this.cursor + 1) % this.nodes.length;

    const stack = this.stacks.get(unitId);
    const chained = stack && now - stack.at < STACK_WINDOW ? Math.min(MAX_STACK, stack.count) : 0;
    this.stacks.set(unitId, { count: chained + 1, at: now });
    const drift = chained === 0 ? Math.random() * 10 - 5 : (chained % 2 === 0 ? -1 : 1) * chained * 11;
    const lift = chained * 12;

    const el = node.el;
    node.born = now;
    el.className = `combat-text tone-${tone}${extra ? ` ${extra}` : ""}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.zIndex = String(this.zIndex++);
    el.style.setProperty("--dx", `${drift}px`);
    el.style.setProperty("--dy", `${-lift}px`);
    // Restart the keyframes even if this span was recycled mid-flight.
    void el.offsetWidth;
    el.classList.add("live");
  }

  dispose(): void {
    for (const node of this.nodes) node.el.remove();
    this.nodes = [];
    this.stacks.clear();
  }
}
