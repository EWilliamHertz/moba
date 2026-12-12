import { useEffect, useRef, useState } from "react";

interface Step {
  title: string;
  body: string;
  tip: string;
}

/**
 * A guided run through the lane: the first match of a new player. The panel
 * sits above the hero HUD and never blocks the battlefield itself.
 */
const STEPS: Step[] = [
  {
    title: "Walk the road",
    body:
      "Click or right-click anywhere on the ground to move. Your Entity walks there and stops. On a tablet, tap the ground.",
    tip: "Space recentres the camera on you. Wheel or a two-finger pinch zooms. Pushing the pointer against a screen edge pans, and on a tablet a two-finger drag pans too.",
  },
  {
    title: "Follow the minions",
    body: "Every 22 seconds a wave marches down each lane. Stay near them: the tower will shoot you before it shoots them.",
    tip: "Last-hitting a minion pays gold. Experience is shared with nearby allies.",
  },
  {
    title: "Strike a target",
    body: "Press A to show your attack range and arm attack-move, then click an enemy. Clicking near a target attacks it directly.",
    tip: "S is hold fire: it drops the current order so you stop swinging.",
  },
  {
    title: "Spend your first point",
    body: "Every Flash and Rite starts unlearned. Press Ctrl with Q, W or E to learn it, or click the + above the slot.",
    tip: "Ranks are capped by level, so a level 1 Entity can only learn one rank of each Flash.",
  },
  {
    title: "Cast a Flash",
    body:
      "Press Q, W or E to arm the spell, then click to aim it. Right-click, Esc or the Cancel button cancels the aim.",
    tip: "Alt-click a heal, guard or haste (or hold Alt with its key) to cast it on yourself. Quick cast fires instantly at the cursor.",
  },
  {
    title: "Unlock the Rite",
    body: "R is your ultimate. Chain levels quickly and rank it as soon as the level cap allows.",
    tip: "Rites usually decide a fight: hold yours until the enemy spends their Flash.",
  },
  {
    title: "Buy relics",
    body: "Press B to open the armory. Gold from minions, jungle guardians, kills and towers buys relics.",
    tip: "Six slots, one relic per playstyle. Click the same relic twice and nothing is charged.",
  },
  {
    title: "Take a jungle camp",
    body: "Camps sit between the lanes. Walk in and attack the guardian; it fights back but never leaves its clearing.",
    tip: "A guardian only regenerates once the fight is over, so commit or step away fully.",
  },
  {
    title: "Break the Nexus",
    body: "Towers defend the road. Destroy the enemy towers, then the Nexus behind them, to win the crossing.",
    tip: "The enemy Entity is playing the same game you are. Pause with Esc whenever you need to.",
  },
];

export function Tutorial({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  // The card covers the lane, so focus moves into it on open and returns to
  // the control that opened it. Escape closes the panel instead of pausing.
  useEffect(() => {
    restoreRef.current = document.activeElement;
    const card = cardRef.current;
    const first = card?.querySelector<HTMLButtonElement>("button");
    (first ?? card)?.focus();
    return () => {
      const restore = restoreRef.current as HTMLElement | null;
      restore?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const card = cardRef.current;
      if (!card) return;
      const focusable = card.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const firstItem = focusable[0];
      const lastItem = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === firstItem || active === card)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && active === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-label="Tutorial">
      <div className="tutorial-card" ref={cardRef} tabIndex={-1}>
        <div className="tutorial-step">
          <span>
            Tutorial · {index + 1} / {STEPS.length}
          </span>
          <div className="tutorial-dots" aria-hidden="true">
            {STEPS.map((entry, dot) => (
              <i key={entry.title} className={dot <= index ? "on" : ""} />
            ))}
          </div>
        </div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <p className="tutorial-tip">{step.tip}</p>
        <div className="tutorial-actions">
          {index > 0 && (
            <button className="ghost" onClick={() => setIndex(index - 1)}>
              Back
            </button>
          )}
          <button
            className="cta"
            onClick={() => (last ? onClose() : setIndex(index + 1))}
          >
            {last ? "Start playing" : "Next"}
          </button>
          <button className="tutorial-skip" onClick={onClose}>
            Skip tutorial
          </button>
        </div>
      </div>
    </div>
  );
}
