import { useEffect, useState } from "react";
import { BIND_ROWS, keyLabel, type BindAction } from "./keys";
import { isTypingTarget } from "./input";

/**
 * The same keybind list in the lobby and the escape menu. The next key press
 * becomes the chosen action; a key already in use is swapped, so two actions
 * can never share a binding.
 */
export function Keybindings({
  binds,
  onChange,
}: {
  binds: Record<BindAction, string>;
  onChange: (binds: Record<BindAction, string>) => void;
}) {
  const [listening, setListening] = useState<BindAction | null>(null);

  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setListening(null);
        return;
      }
      const next = { ...binds };
      const previous = next[listening];
      const holder = (Object.keys(next) as BindAction[]).find(
        (action) => action !== listening && next[action] === event.code,
      );
      if (holder) next[holder] = previous;
      next[listening] = event.code;
      onChange(next);
      setListening(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [listening, binds, onChange]);

  return (
    <div className="bindings">
      {BIND_ROWS.map((row) => (
        <div className="bind-row" key={row.action}>
          <span className="bind-label">
            {row.label}
            <small>{row.hint}</small>
          </span>
          <button
            className={`bind-key ${listening === row.action ? "listening" : ""}`}
            onClick={() => setListening(listening === row.action ? null : row.action)}
          >
            {listening === row.action ? "press a key…" : keyLabel(binds[row.action])}
          </button>
        </div>
      ))}
      <p className="muted small">
        Esc cancels the capture. Click a key, press the new one, and the old key is released.
      </p>
    </div>
  );
}
