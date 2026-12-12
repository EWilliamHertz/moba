import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ABILITY_SLOTS,
  ENTITIES,
  ENTITY_LIST,
  abilityNumbers,
  type EntityId,
  type Faction,
} from "../game/entities";
import type { Session } from "./EntryGate";
import { GlimmerMark } from "./GlimmerMark";
import { EntityArt } from "./entityArt";
import { preloadEntityModels } from "../render/entityModels";

const FACTION_TONE: Record<Faction, { color: string; glow: string }> = {
  Solari: { color: "#f2a900", glow: "rgba(242,169,0,0.36)" },
  Umbri: { color: "#a78bfa", glow: "rgba(167,139,250,0.36)" },
  Terra: { color: "#34d399", glow: "rgba(52,211,153,0.36)" },
  Aether: { color: "#38bdf8", glow: "rgba(56,189,248,0.36)" },
};

const STAT_KEYS = ["maxHp", "attackDamage", "abilityPower", "armor", "speed", "range"] as const;
type StatKey = (typeof STAT_KEYS)[number];

function statText(key: StatKey, value: number, ranged: boolean): string {
  if (key === "speed") return value.toFixed(1);
  if (key === "range") return ranged ? value.toFixed(1) : "melee";
  return `${Math.round(value)}`;
}

/**
 * The Choosing, in the shape MOBA clients use: a rail of small portraits, a
 * full splash for the highlighted Entity, a dossier beside it and one Ready
 * button that locks the pick in.
 */
export function EntitySelect({
  session,
  party,
  fillBots,
  onToggleBots,
  onPick,
  onBack,
  onSignOut,
  initial,
}: {
  session: Session;
  party: string[];
  fillBots: boolean;
  onToggleBots: () => void;
  onPick: (entity: EntityId) => void;
  onBack: () => void;
  onSignOut: () => void;
  /** The Entity picked last time, so a returning player starts on it. */
  initial?: EntityId;
}) {
  const [selected, setSelected] = useState<EntityId>(initial ?? ENTITY_LIST[0]);
  const [locked, setLocked] = useState<EntityId | null>(null);
  const timer = useRef<number | null>(null);

  const def = ENTITIES[selected];
  const tone = FACTION_TONE[def.faction];

  const peak = useMemo(() => {
    const high = Object.fromEntries(STAT_KEYS.map((key) => [key, 1])) as Record<StatKey, number>;
    for (const id of ENTITY_LIST) {
      for (const key of STAT_KEYS) high[key] = Math.max(high[key], ENTITIES[id][key]);
    }
    return high;
  }, []);

  const prepare = useCallback(() => {
    if (locked) return;
    setLocked(selected);
    timer.current = window.setTimeout(() => onPick(selected), 520);
  }, [locked, onPick, selected]);

  // The GLB for whatever is highlighted starts now, so the lane opens on the
  // rigged model instead of the block stand-in.
  useEffect(() => {
    preloadEntityModels([selected]);
  }, [selected]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const surprise = () => {
    if (locked) return;
    const pool = ENTITY_LIST.filter((id) => id !== selected);
    setSelected(pool[Math.floor(Math.random() * pool.length)] ?? ENTITY_LIST[0]);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const digit = Number(event.key);
      if (digit >= 1 && digit <= ENTITY_LIST.length) {
        setSelected(ENTITY_LIST[digit - 1]);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        prepare();
        return;
      }
      if (event.key === "Escape" && !locked) {
        event.preventDefault();
        onBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, onBack, prepare]);

  return (
    <div
      className={`overlay select-screen ${locked ? "is-locked" : ""}`}
      style={{ "--accent": tone.color, "--glow": tone.glow } as CSSProperties}
    >
      <header className="es-top">
        <button className="es-back" onClick={onBack} disabled={Boolean(locked)}>
          ← Lobby
        </button>
        <div className="es-heading">
          <GlimmerMark size={30} />
          <div>
            <p className="eyebrow">The Choosing · Glimmerfall</p>
            <h1>Choose your Entity</h1>
          </div>
        </div>
        <div className="account-chip es-account">
          <span className="account-name">{session.name}</span>
          <span className="account-mode">
            {session.guest ? "offline" : session.email ?? "signed in"}
          </span>
          {!session.guest && (
            <button className="account-out" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </div>
      </header>

      <div className="es-body">
        <aside className="es-roster" aria-label="Entity roster">
          <span className="es-roster-label">Roster</span>
          {ENTITY_LIST.map((id, index) => {
            const entry = ENTITIES[id];
            return (
              <button
                key={id}
                className={`es-portrait ${selected === id ? "active" : ""}`}
                style={{ "--tone": FACTION_TONE[entry.faction].color } as CSSProperties}
                aria-pressed={selected === id}
                onClick={() => setSelected(id)}
                title={`${entry.name} · ${entry.role}`}
              >
                <EntityArt id={id} />
                <span className="es-portrait-key">{index + 1}</span>
                <span className="es-portrait-name">{entry.name.split(" ").slice(-1)}</span>
              </button>
            );
          })}
          <button className="es-portrait es-random" onClick={surprise} title="Pick at random">
            <span className="es-random-glyph" aria-hidden="true">
              ✦
            </span>
            <span className="es-portrait-name">Random</span>
          </button>
        </aside>

        <section className="es-stage" aria-label={`${def.name} splash`}>
          <EntityArt key={selected} id={selected} className="es-splash" />
          <div className="es-stage-veil" />
          <div className="es-stage-copy">
            <span className="chip es-chip">
              {def.faction} · {def.role}
            </span>
            <h2>{def.name}</h2>
            <p className="es-title">{def.title}</p>
          </div>
          <p className="es-blurb">{def.blurb}</p>
        </section>

        <aside className="es-sheet" aria-label="Entity dossier">
          <div className="es-sheet-head">
            <p className="eyebrow">Dossier</p>
            <span className="es-role">{def.role}</span>
          </div>

          <div className="es-stats">
            <Stat label="Health" value={def.maxHp} peak={peak.maxHp} text={statText("maxHp", def.maxHp, def.ranged)} />
            <Stat label="Attack" value={def.attackDamage} peak={peak.attackDamage} text={statText("attackDamage", def.attackDamage, def.ranged)} />
            <Stat label="Power" value={def.abilityPower} peak={peak.abilityPower} text={statText("abilityPower", def.abilityPower, def.ranged)} />
            <Stat label="Armour" value={def.armor} peak={peak.armor} text={statText("armor", def.armor, def.ranged)} />
            <Stat label="Speed" value={def.speed} peak={peak.speed} text={statText("speed", def.speed, def.ranged)} />
            <Stat label="Range" value={def.range} peak={peak.range} text={statText("range", def.range, def.ranged)} />
          </div>

          <p className="es-kit-label">Flashes &amp; Rites</p>
          <ul className="es-kit">
            {ABILITY_SLOTS.map((slot) => {
              const ability = def.abilities[slot];
              const numbers = abilityNumbers(ability, 1);
              const impact =
                numbers.damage ||
                numbers.shield ||
                numbers.heal ||
                numbers.beamDamage ||
                numbers.wardHeal;
              return (
                <li key={slot}>
                  <span className="es-ability-slot">{slot.toUpperCase()}</span>
                  <span className="es-ability-copy">
                    <b>{ability.name}</b>
                    <small>{ability.description}</small>
                    <small className="es-ability-kind">
                      {ability.channel
                        ? `Rite · ${ability.channel.toFixed(1)}s channel`
                        : "Flash · instant"}
                    </small>
                  </span>
                  <span className="es-ability-numbers">
                    {impact > 0 && <i>{impact}</i>}
                    <em>{Math.round(numbers.cooldown)}s</em>
                  </span>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      <footer className="es-foot">
        <div className="es-options">
          <div className="es-bots">
            <div>
              <b>Fill the lanes with bots</b>
              <small>Two allied Entities and three enemies when no one else joins.</small>
            </div>
            <button
              className={`switch ${fillBots ? "on" : ""}`}
              role="switch"
              aria-checked={fillBots}
              aria-label="Fill the lanes with bots"
              onClick={onToggleBots}
            >
              <span />
            </button>
          </div>
          <p className="es-party">
            {party.length > 0
              ? `Party · ${party.join(" · ")}`
              : "Queueing solo — bots take the empty seats"}
          </p>
        </div>
        <div className="es-ready">
          <span className="es-hint">
            1–{ENTITY_LIST.length} choose · Enter ready · Esc lobby
          </span>
          <button className="cta es-ready-button" onClick={prepare} disabled={Boolean(locked)}>
            <b>{locked ? "Locked in" : "Ready"}</b>
            <small>{locked ? ENTITIES[locked].name : `Lock in ${def.name}`}</small>
          </button>
        </div>
      </footer>
    </div>
  );
}

function Stat({
  label,
  value,
  peak,
  text,
}: {
  label: string;
  value: number;
  peak: number;
  text: string;
}) {
  const ratio = peak > 0 ? Math.max(0.08, Math.min(1, value / peak)) : 0;
  return (
    <div className="es-stat">
      <span className="es-stat-label">{label}</span>
      <span className="es-stat-track">
        <i style={{ width: `${ratio * 100}%` }} />
      </span>
      <b className="es-stat-value">{text}</b>
    </div>
  );
}
