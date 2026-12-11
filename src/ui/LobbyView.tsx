import { useEffect, useRef, useState } from "react";
import type { Session } from "./EntryGate";
import { GlimmerMark } from "./GlimmerMark";
import { FriendsPanel } from "./FriendsPanel";
import { MusicPlayer } from "./MusicPlayer";
import { Keybindings } from "./Keybindings";
import type { BindAction } from "./keys";
import { NetworkScreens } from "./NetworkScreens";
import { FriendsIcon, MusicIcon } from "./icons";
import { MAPS, type MapId } from "../game/config";
import type { SceneQuality } from "../render/scene";
import type { LobbyMode, MatchOptions, Social } from "../net/social";
import { maxSquadFor, modeFor, modesForMap } from "../net/modes";
import { useArenaServer } from "../net/arenaServer";
import { ENTITIES } from "../game/entities";
import type { MatchResult } from "../game/history";
import type { MatchRecord } from "../net/stats";

type ClientTab = "play" | "settings";
type LobbySettingsTab = "graphics" | "music" | "keybindings";
const LOBBY_SETTINGS_TABS: { id: LobbySettingsTab; label: string }[] = [
  { id: "graphics", label: "Graphics" },
  { id: "music", label: "Music" },
  { id: "keybindings", label: "Keybindings" },
];

function elapsed(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function LobbyView({
  session,
  social,
  quality,
  onQuality,
  music,
  onMusic,
  musicVolume,
  onMusicVolume,
  sfx,
  onSfx,
  sfxVolume,
  onSfxVolume,
  quickCast,
  onQuickCast,
  combatText,
  onCombatText,
  binds,
  onBinds,
  mapId,
  onMap,
  onQueue,
  onTutorial,
  onSignOut,
  lastMode,
  history,
  record,
}: {
  session: Session;
  social: Social;
  quality: SceneQuality;
  onQuality: (quality: SceneQuality) => void;
  music: boolean;
  onMusic: (enabled: boolean) => void;
  musicVolume: number;
  onMusicVolume: (volume: number) => void;
  sfx: boolean;
  onSfx: (enabled: boolean) => void;
  sfxVolume: number;
  onSfxVolume: (volume: number) => void;
  quickCast: boolean;
  onQuickCast: (enabled: boolean) => void;
  combatText: boolean;
  onCombatText: (enabled: boolean) => void;
  binds: Record<BindAction, string>;
  onBinds: (binds: Record<BindAction, string>) => void;
  mapId: MapId;
  onMap: (mapId: MapId) => void;
  onQueue: (options: MatchOptions) => void;
  onTutorial: () => void;
  onSignOut: () => void;
  /** The queue used last time, restored so the setup survives a reload. */
  lastMode: LobbyMode;
  history: MatchResult[];
  record: MatchRecord | null;
}) {
  const [tab, setTab] = useState<ClientTab>("play");
  const [settingsTab, setSettingsTab] = useState<LobbySettingsTab>("graphics");
  const [mode, setMode] = useState<LobbyMode>(() => {
    const list = modesForMap(mapId);
    return list.some((entry) => entry.id === lastMode) ? lastMode : list[0].id;
  });
  const [party, setParty] = useState<string[]>([]);
  const [rivals, setRivals] = useState<string[]>([]);
  const [roomName, setRoomName] = useState(() => `${session.name}'s room`);
  const [searching, setSearching] = useState(false);
  // The Oracle gameplay server reports which arenas have Entities in them.
  const arena = useArenaServer(mapId, session.name);
  const [found, setFound] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [musicOpen, setMusicOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  // Play opens the map sheet first, then the mode sheet for that arena.
  const [setupStep, setSetupStep] = useState<"closed" | "map" | "mode">("closed");
  const [fillBots, setFillBots] = useState(true);
  const queueRef = useRef(onQueue);
  queueRef.current = onQueue;

  // Each arena runs its own queues; the Glimmergate has no third road to fill.
  const modeList = modesForMap(mapId);
  const activeMode = modeFor(mapId, mode);
  const partyLimit = mode === "duo" ? 1 : mode === "custom" ? activeMode.squad - 1 : 0;
  const rivalLimit = activeMode.squad - 1;
  const options: MatchOptions = { mode, party, rivals, fillBots };
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Changing arena must never leave a queue, a party or a rival list that this
  // map cannot hold: switching to the Glimmergate trims 2v2 back to one friend.
  useEffect(() => {
    const list = modesForMap(mapId);
    if (!list.some((entry) => entry.id === mode)) setMode(list[0].id);
    const limit = Math.max(0, modeFor(mapId, mode).squad - 1);
    setParty((previous) => (previous.length > limit ? previous.slice(0, limit) : previous));
    setRivals((previous) => (previous.length > limit ? previous.slice(0, limit) : previous));
  }, [mapId, mode]);

  useEffect(() => {
    if (!searching) return;
    const tick = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(tick);
  }, [searching]);

  useEffect(() => {
    if (!searching) return;
    const wait =
      mode === "solo"
        ? 4200
        : mode === "solo1v1"
          ? 2200
          : mode === "aram"
            ? 2600
            : mode === "duo"
              ? 2800
              : 900;
    const foundAt = window.setTimeout(() => setFound(true), wait);
    const enterAt = window.setTimeout(() => queueRef.current(optionsRef.current), wait + 1400);
    return () => {
      window.clearTimeout(foundAt);
      window.clearTimeout(enterAt);
    };
  }, [searching, mode]);

  const begin = () => {
    setSeconds(0);
    setFound(false);
    setSearching(true);
  };

  const cancel = () => {
    setSearching(false);
    setFound(false);
    setSeconds(0);
  };

  const invited = [...party, ...rivals];

  const toggleInvite = (name: string) => {
    if (invited.includes(name)) {
      setParty((previous) => previous.filter((entry) => entry !== name));
      setRivals((previous) => previous.filter((entry) => entry !== name));
      return;
    }
    if (party.length < partyLimit) {
      setParty((previous) => [...previous, name]);
    } else if (mode === "custom" && rivals.length < rivalLimit) {
      setRivals((previous) => [...previous, name]);
    }
  };

  const setSide = (name: string, side: "ally" | "rival") => {
    setParty((previous) => previous.filter((entry) => entry !== name));
    setRivals((previous) => previous.filter((entry) => entry !== name));
    if (side === "ally") {
      setParty((previous) => (previous.length < partyLimit ? [...previous, name] : previous));
    } else {
      setRivals((previous) => (previous.length < rivalLimit ? [...previous, name] : previous));
    }
  };

  const selectMode = (next: LobbyMode) => {
    setMode(next);
    setTab("play");
    if (next !== "custom") setRivals([]);
    if (next === "duo") setParty((previous) => previous.slice(0, 1));
    if (next === "solo" || next === "solo1v1" || next === "practice" || next === "aram") {
      setParty([]);
    }
  };

  const openSlots = Math.max(0, partyLimit - party.length);
  const roomMode = mode === "custom";

  return (
    <div className="overlay lobby">
      <div className="lobby-shell">
        <header className="lobby-top">
          <div className="lobby-ident">
            <GlimmerMark size={46} />
            <div>
              <p className="eyebrow">Glimmerfall · {MAPS[mapId].name}</p>
              <h1 className="lobby-wordmark">
                GLIMMER<span>FALL</span> ARENA
              </h1>
            </div>
          </div>
          <div className="lobby-tools">
            <button
              className={`lobby-tool ${tab === "play" ? "active" : ""}`}
              aria-pressed={tab === "play"}
              onClick={() => setTab("play")}
            >
              Play
            </button>
            <button
              className={`lobby-tool ${tab === "settings" ? "active" : ""}`}
              aria-pressed={tab === "settings"}
              onClick={() => setTab("settings")}
            >
              Settings
            </button>
          </div>
          <div className="account-chip lobby-account">
            <span className="account-name">{session.name}</span>
            <span className="account-mode">
              {session.guest ? "offline" : session.email ?? "signed in"}
            </span>
            {record && record.matches > 0 && (
              <span className="account-record">
                {record.wins}W · {record.losses}L
              </span>
            )}
            <span className="account-mode">build 1.08</span>
            {!session.guest && (
              <button className="account-out" onClick={onSignOut}>
                Sign out
              </button>
            )}
          </div>
        </header>

        <div className="client-body">
          <main className="client-main">
            {tab === "settings" ? (
              <section className="settings-panel">
                <div className="store-head">
                  <div>
                    <p className="eyebrow">Client options</p>
                    <h2 className="store-title">Settings</h2>
                    <p className="store-lede">
                      Graphics, music and battle sound. Everything here applies the moment you
                      click it — in the lobby and in a live lane.
                    </p>
                  </div>
                  <div className="store-wallet">
                    <span>Saved on this device</span>
                    <b>auto</b>
                  </div>
                </div>

                <div className="settings-subtabs" role="tablist" aria-label="Settings pages">
                  {LOBBY_SETTINGS_TABS.map((entry) => (
                    <button
                      key={entry.id}
                      role="tab"
                      aria-selected={settingsTab === entry.id}
                      className={`settings-subtab ${settingsTab === entry.id ? "on" : ""}`}
                      onClick={() => setSettingsTab(entry.id)}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>

                <div className="settings-grid">
                  {settingsTab === "graphics" && (
                    <>
                      <section className="settings-card">
                        <h3>Graphics</h3>
                        <p>
                          High quality draws the rigged Hyper3D Entities with studio lighting.
                          Toaster swaps in the block models, drops the pixel ratio and keeps weak
                          GPUs and tablets smooth.
                        </p>
                        <div className="quality-picker">
                          <button
                            className={`quality-option ${quality === "high" ? "on" : ""}`}
                            aria-pressed={quality === "high"}
                            onClick={() => onQuality("high")}
                          >
                            High quality PC
                          </button>
                          <button
                            className={`quality-option ${quality === "toaster" ? "on" : ""}`}
                            aria-pressed={quality === "toaster"}
                            onClick={() => onQuality("toaster")}
                          >
                            Toaster mode
                          </button>
                        </div>
                        <small className="settings-note">
                          Switches instantly · no reload; rigged models stream in as they finish.
                        </small>
                        <div className="setting-row">
                          <div>
                            <b>Combat text</b>
                            <small>
                              Floating damage, healing and shield numbers above the units that take
                              the hit.
                            </small>
                          </div>
                          <button
                            className={`switch ${combatText ? "on" : ""}`}
                            role="switch"
                            aria-checked={combatText}
                            aria-label="Combat text"
                            onClick={() => onCombatText(!combatText)}
                          >
                            <span />
                          </button>
                        </div>
                      </section>

                      <section className="settings-card">
                        <h3>Controls</h3>
                        <div className="setting-row">
                          <div>
                            <b>Quick cast</b>
                            <small>
                              On: Q W E R fire at the cursor. Off: pick the spell, then click to aim.
                            </small>
                          </div>
                          <button
                            className={`switch ${quickCast ? "on" : ""}`}
                            role="switch"
                            aria-checked={quickCast}
                            aria-label="Quick cast"
                            onClick={() => onQuickCast(!quickCast)}
                          >
                            <span />
                          </button>
                        </div>
                        <p className="settings-keys">
                          Click move · A attack-move · Q W E R cast · Ctrl + Q W E R level · S hold
                          fire · V recall · Tab scoreboard · B armory · Space recentre · Esc pause
                        </p>
                      </section>

                      <section className="settings-card">
                        <h3>Privacy and terms</h3>
                        <p>What the game stores on your account, and the rules of the crossing.</p>
                        <div className="legal-links">
                          <a href="/privacy.html" target="_blank" rel="noreferrer">
                            Privacy note
                          </a>
                          <a href="/terms.html" target="_blank" rel="noreferrer">
                            Terms
                          </a>
                        </div>
                      </section>
                    </>
                  )}

                  {settingsTab === "music" && (
                    <>
                      <section className="settings-card">
                        <h3>Music</h3>
                        <p>The three lobby and battle tracks stay loaded when muted.</p>
                        <div className="setting-row">
                          <div>
                            <b>{music ? `Volume ${Math.round(musicVolume * 100)}%` : "Muted"}</b>
                            <small>Before the Road · The Choosing · The Sundered Road</small>
                          </div>
                          <button
                            className={`switch ${music ? "on" : ""}`}
                            role="switch"
                            aria-checked={music}
                            aria-label="Music"
                            onClick={() => onMusic(!music)}
                          >
                            <span />
                          </button>
                        </div>
                        <input
                          className="volume-slider"
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={musicVolume}
                          aria-label="Music volume"
                          onChange={(event) => onMusicVolume(Number(event.target.value))}
                        />
                      </section>

                      <section className="settings-card">
                        <h3>Battle sound</h3>
                        <p>Casts, impacts, deaths, towers, recalls and the match sting.</p>
                        <div className="setting-row">
                          <div>
                            <b>{sfx ? `Volume ${Math.round(sfxVolume * 100)}%` : "Muted"}</b>
                            <small>Independent of the music</small>
                          </div>
                          <button
                            className={`switch ${sfx ? "on" : ""}`}
                            role="switch"
                            aria-checked={sfx}
                            aria-label="Battle sound"
                            onClick={() => onSfx(!sfx)}
                          >
                            <span />
                          </button>
                        </div>
                        <input
                          className="volume-slider"
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={sfxVolume}
                          aria-label="Battle sound volume"
                          onChange={(event) => onSfxVolume(Number(event.target.value))}
                        />
                      </section>
                    </>
                  )}

                  {settingsTab === "keybindings" && (
                    <section className="settings-card settings-card-wide">
                      <h3>Keybindings</h3>
                      <p>
                        Click a key, then press the new one. A key already in use is swapped, so
                        no two actions ever share a binding.
                      </p>
                      <Keybindings binds={binds} onChange={onBinds} />
                    </section>
                  )}
                </div>
              </section>
            ) : (
              <section className="queue-panel">
                {/* Solari Vanguard holds the right; the Umbri king answers from the left. */}
                <img className="queue-backdrop" src="/images/entities/solari-vanguard.webp" alt="" />
                <img
                  className="queue-backdrop is-left"
                  src="/images/entities/nightfall-king.webp"
                  alt=""
                />
                <div className="queue-copy">
                  <p className="eyebrow">
                    Queue · {MAPS[mapId].lanes.length === 1 ? "one road awaits" : "three roads await"}
                  </p>
                  <h2 className="queue-title">
                    {roomMode ? "Open a custom room." : "Your Constellation is waiting."}
                  </h2>
                  <p className="queue-lede">
                    {roomMode
                      ? "Name the room, invite friends from the list, then put them on your side or the other one. Empty slots become bots."
                      : "Twenty-five level points, twenty-five ranks: every Flash and Rite to 6, one Rite to 7. Every queue fills with bots; invite one friend for duo, or hold a custom room against them."}
                  </p>
                </div>

                {/* Play -> arena sheet -> mode sheet: one clear decision each step. */}
                <div className="queue-play">
                  <div className="queue-play-copy">
                    <span className="queue-state-label">Current setup</span>
                    <b>
                      {activeMode.label} · {MAPS[mapId].name}
                    </b>
                    <small>
                      {activeMode.meta} · {party.length + 1} party ·{" "}
                      {fillBots ? "bots fill empty slots" : "no bots"}
                    </small>
                    <small>Pick an arena, then pick from the queues that arena runs.</small>
                  </div>
                  <div className="queue-cta-row">
                    <div className="queue-cta-main">
                      <button
                        className="cta queue-button queue-play-button"
                        onClick={() => setSetupStep("map")}
                        disabled={searching}
                      >
                        {searching
                          ? found
                            ? "Match found — entering"
                            : `Searching · ${elapsed(seconds)}`
                          : "Play"}
                      </button>
                    </div>
                    <button
                      className={`queue-tool ${musicOpen ? "active" : ""}`}
                      aria-pressed={musicOpen}
                      onClick={() => setMusicOpen((open) => !open)}
                      title="Music player"
                    >
                      <MusicIcon size={17} />
                      <small>Music</small>
                    </button>
                    <button
                      className={`queue-tool ${friendsOpen ? "active" : ""}`}
                      aria-pressed={friendsOpen}
                      onClick={() => setFriendsOpen((open) => !open)}
                      title="Friends and messages"
                    >
                      <FriendsIcon size={17} />
                      <small>Friends</small>
                    </button>
                  </div>
                  <button
                    className="queue-tutorial"
                    onClick={onTutorial}
                    title="Learn the lane"
                  >
                    <span aria-hidden="true">?</span>
                    Tutorial · learn the lane, leave whenever you like
                  </button>

                  {history.length > 0 && (
                    <div className="queue-history">
                      <span className="queue-state-label">Recent crossings</span>
                      <ul>
                        {history.slice(0, 3).map((entry) => (
                          <li
                            key={`${entry.at}-${entry.mode}`}
                            className={entry.win ? "win" : "loss"}
                          >
                            <b>{entry.win ? "Win" : "Loss"}</b>
                            <span>
                              {entry.mode} · {ENTITIES[entry.entity]?.name ?? entry.entity} ·{" "}
                              {elapsed(entry.seconds)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {setupStep === "map" && (
                  <div
                    className="overlay match-setup-overlay"
                    onClick={() => setSetupStep("closed")}
                  >
                    <div
                      className="panel wide match-setup map-select"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <header className="setup-head">
                        <div>
                          <p className="eyebrow">Step 1 · Arena</p>
                          <h2 className="panel-title">Choose your crossing</h2>
                        </div>
                        <button
                          className="setup-close"
                          onClick={() => setSetupStep("closed")}
                          aria-label="Close map select"
                        >
                          ×
                        </button>
                      </header>

                      <div className="map-select-grid">
                        {(Object.keys(MAPS) as MapId[]).map((id) => {
                          const entry = MAPS[id];
                          return (
                            <button
                              key={id}
                              className={`map-card ${mapId === id ? "on" : ""}`}
                              onClick={() => {
                                onMap(id);
                                // Snap the selection to a queue this arena runs.
                                const next = modesForMap(id);
                                if (!next.some((item) => item.id === mode)) setMode(next[0].id);
                                setSetupStep("mode");
                              }}
                            >
                              <span className="map-card-tag">{entry.subtitle}</span>
                              <b>{entry.name}</b>
                              <span className="map-card-blurb">{entry.blurb}</span>
                              <span className="map-card-facts">
                                <i>{entry.size}</i>
                                <i>
                                  {entry.lanes.length} lane{entry.lanes.length === 1 ? "" : "s"}
                                </i>
                                <i>{entry.camps.length} camps</i>
                                <i>
                                  max {maxSquadFor(id)}v{maxSquadFor(id)}
                                </i>
                              </span>
                              <span className="map-card-go">Choose this arena →</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="queue-note">
                        Every arena runs its own queues. The Sundered Crossing and Duskwater offer
                        1v1, 2v2 and 3v3; the Glimmergate is a single road, so it runs duels, 2v2
                        brawls and ARAM instead of 3v3.
                      </p>
                    </div>
                  </div>
                )}

                {setupStep === "mode" && (
                  <div
                    className="overlay match-setup-overlay"
                    onClick={() => {
                      if (!searching) setSetupStep("closed");
                    }}
                  >
                    <div
                      className="panel wide match-setup"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <header className="setup-head">
                        <div>
                          <p className="eyebrow">Step 2 · Mode · {MAPS[mapId].name}</p>
                          <h2 className="panel-title">How are you playing?</h2>
                        </div>
                        <button
                          className="setup-close"
                          onClick={() => setSetupStep("closed")}
                          disabled={searching}
                          aria-label="Close match setup"
                        >
                          ×
                        </button>
                      </header>

                <div className="setup-arena">
                  <div className="setup-arena-copy">
                    <span className="queue-state-label">Arena</span>
                    <b>{MAPS[mapId].name}</b>
                    <small>
                      {MAPS[mapId].size} · {MAPS[mapId].subtitle}
                    </small>
                  </div>
                  <button
                    className="ghost small-btn"
                    onClick={() => setSetupStep("map")}
                    disabled={searching}
                  >
                    Change arena
                  </button>
                </div>

                <div className="queue-modes" role="group" aria-label="Queue mode">
                  {modeList.map((item) => (
                    <button
                      key={item.id}
                      className={`mode-card ${mode === item.id ? "active" : ""}`}
                      onClick={() => selectMode(item.id)}
                      disabled={searching}
                      aria-pressed={mode === item.id}
                    >
                      <span className="mode-head">
                        <span className="mode-label">{item.label}</span>
                        <span className="mode-time">{item.time}</span>
                      </span>
                      <span className="mode-name">{item.title}</span>
                      <span className="mode-meta">{item.meta}</span>
                    </button>
                  ))}
                </div>

                <div
                  className={`queue-state ${searching ? "is-searching" : ""} ${
                    found ? "is-found" : ""
                  }`}
                  aria-live="polite"
                >
                  <div>
                    <span className="queue-state-label">
                      {found ? "Match found" : searching ? "Searching" : "Estimated wait"}
                    </span>
                    <b className="queue-state-time">
                      {found ? "Entering the arena" : searching ? elapsed(seconds) : activeMode.time}
                    </b>
                  </div>
                  <span className="queue-state-note">
                    {found
                      ? "Your Constellation is being drawn."
                      : searching
                        ? `${activeMode.meta} · cancel any time`
                        : `${activeMode.title} · ${activeMode.meta}`}
                  </span>
                </div>

                {roomMode && (
                  <div className="custom-room">
                    <div className="custom-head">
                      <b>Custom room</b>
                      <small>
                        {party.length + 1} allies · {rivals.length} rivals · bots fill
                      </small>
                    </div>
                    <label className="room-name">
                      <span>Room name</span>
                      <input
                        value={roomName}
                        maxLength={28}
                        onChange={(event) => setRoomName(event.target.value)}
                        placeholder="Friday night lane"
                      />
                    </label>
                    {invited.length === 0 ? (
                      <p className="custom-empty">
                        Invite friends from the Friends dock beside Play, then send them to your
                        side or the other one.
                      </p>
                    ) : (
                      <div className="custom-list">
                        {invited.map((name) => (
                          <div className="custom-row" key={name}>
                            <span className="custom-name">{name}</span>
                            <div className="side-toggle">
                              <button
                                className={party.includes(name) ? "on" : ""}
                                onClick={() => setSide(name, "ally")}
                              >
                                Ally
                              </button>
                              <button
                                className={rivals.includes(name) ? "on" : ""}
                                onClick={() => setSide(name, "rival")}
                              >
                                Opponent
                              </button>
                              <button className="quiet" onClick={() => toggleInvite(name)}>
                                ×
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="custom-note">
                      Friends are accepted accounts, bot-controlled in this local build. Invites are
                      not synced yet; empty slots are practice bots.
                    </p>
                  </div>
                )}

                <div className="party-label">
                  <span>Party</span>
                  <span>
                    {party.length + 1} / {partyLimit + 1}
                  </span>
                </div>
                <div className="party-row">
                  <div className="party-slot filled">
                    <span className="party-avatar">{session.name.slice(0, 1).toUpperCase()}</span>
                    <span>
                      <b>{session.name}</b>
                      <small>you</small>
                    </span>
                  </div>
                  {party.map((name) => (
                    <div className="party-slot filled" key={name}>
                      <span className="party-avatar">{name.slice(0, 1).toUpperCase()}</span>
                      <span>
                        <b>{name}</b>
                        <small>friend · bot in lane</small>
                      </span>
                    </div>
                  ))}
                  {Array.from({ length: openSlots }, (_, index) => (
                    <div className="party-slot" key={`open-${index}`}>
                      <span className="party-plus">+</span>
                      <span>
                        <b>Open slot</b>
                        <small>invite a friend</small>
                      </span>
                    </div>
                  ))}
                </div>

                <div className="setup-bots">
                  <span>
                    <b>Fill empty slots with bots</b>
                    <small>Off leaves the lanes to you and your party.</small>
                  </span>
                  <button
                    className={`switch ${fillBots ? "on" : ""}`}
                    role="switch"
                    aria-checked={fillBots}
                    aria-label="Fill empty slots with bots"
                    disabled={searching}
                    onClick={() => setFillBots((value) => !value)}
                  >
                    <span />
                  </button>
                </div>

                <div className="queue-cta-row setup-actions">
                  <div className="queue-cta-main">
                    {!searching ? (
                      <button className="cta queue-button" onClick={begin}>
                        {roomMode
                          ? `Play custom room${roomName ? ` · ${roomName}` : ""}`
                          : activeMode.cta}
                      </button>
                    ) : found ? (
                      <button className="cta queue-button" disabled>
                        Match found — entering
                      </button>
                    ) : (
                      <button className="ghost queue-button" onClick={cancel}>
                        Cancel search · {elapsed(seconds)}
                      </button>
                    )}
                  </div>
                  <button
                    className="ghost queue-button setup-back"
                    onClick={() => setSetupStep("map")}
                    disabled={searching}
                  >
                    ← Arenas
                  </button>
                </div>
                <p className="queue-note">{activeMode.note}</p>
                    </div>
                  </div>
                )}
              </section>
            )}
          </main>

          <NetworkScreens />
        </div>

        <footer className="lobby-foot">
          <span>
            <b>Controls</b> · click move · A attack-move · Q W E R cast · Ctrl + Q W E R level ·
            S hold fire · V recall · Tab scoreboard · B armory · Space recentre · Esc pause
          </span>
          <span className="lobby-net" title={arena.url}>
            <i className={`net-dot ${arena.state}`} aria-hidden="true" />
            Arena server ·{" "}
            {arena.state === "online"
              ? `${arena.players} online`
              : arena.state === "checking"
                ? "checking"
                : "offline"}
          </span>
          <span>glimmerfall-shared · build 1.08</span>
        </footer>

        {(musicOpen || friendsOpen) && (
          <div className="dock-row">
            {musicOpen && (
              <MusicPlayer
                onClose={() => setMusicOpen(false)}
                volume={musicVolume}
                onVolume={onMusicVolume}
              />
            )}
            {friendsOpen && (
              <div className="dock dock-friends">
                <FriendsPanel
                  social={social}
                  invited={invited}
                  onInvite={toggleInvite}
                  onClose={() => setFriendsOpen(false)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
