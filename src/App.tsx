import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { CONFIG, MAP, MAPS, applyMap, type MapId, xpToNext } from "./game/config";
import {
  ABILITY_SLOTS,
  ENTITIES,
  ENTITY_LIST,
  MAX_RANK,
  abilityCooldown,
  abilityNumbers,
  canLearnRank,
  type AbilitySlot,
  type Faction,
  type EntityId,
} from "./game/entities";
import {
  allUnits,
  beginRecall,
  buyItem,
  cancelRecall,
  castAbility,
  championOf,
  clearOrder,
  createWorld,
  findUnit,
  levelAbility,
  nearestUnit,
  orderAttack,
  orderAttackMove,
  orderMove,
  sellItem,
  stepWorld,
  SELL_REFUND_SHARE,
  SELL_UNDO_WINDOW,
  type CombatTextVariant,
  type Team,
  type Unit,
  type World,
} from "./game/sim";
import { SHOP_ITEM_BY_ID, shopItemIconUrl, type ShopItemId } from "./game/items";
import { v2 } from "./game/math";
import { SceneView, type SceneQuality } from "./render/scene";
import { modelLoadState, preloadEntityModels, subscribeModelLoad } from "./render/entityModels";
import { addResult, loadHistory, type MatchResult } from "./game/history";
import { recordMatch, subscribeMatchRecord, type MatchRecord } from "./net/stats";
import { configureMusic, playScene, type MusicScene } from "./audio/music";
import { configureSfx, playCue, playTowerShot } from "./audio/sfx";
import { EntryGate, type Session } from "./ui/EntryGate";
import { GlimmerMark } from "./ui/GlimmerMark";
import { LobbyView } from "./ui/LobbyView";
import { EntitySelect } from "./ui/EntitySelect";
import { EntityArt, preloadEntityArt } from "./ui/entityArt";
import { Shop } from "./ui/Shop";
import { Tutorial } from "./ui/Tutorial";
import { Keybindings } from "./ui/Keybindings";
import { CombatTextLayer } from "./ui/combatText";
import {
  ArmoryIcon,
  BoardIcon,
  PauseIcon,
  RecallIcon,
  SoundOffIcon,
  SoundOnIcon,
} from "./ui/icons";
import { keyLabel, type BindAction } from "./ui/keys";
import { isTypingTarget } from "./ui/input";
import { signOutNow } from "./net/auth";
import { useSocial, type LobbyMode, type MatchOptions } from "./net/social";
import { squadSizeFor } from "./net/modes";

type Phase = "lobby" | "select" | "playing" | "paused" | "break" | "over";

interface HudUnit {
  id: number;
  team: Team;
  kind: Unit["kind"];
  entity: EntityId | null;
  x: number;
  z: number;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Champions only: the target inspector reads these. */
  level?: number;
  mana?: number;
  maxMana?: number;
  shield?: number;
  ad?: number;
  ap?: number;
  armor?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  goldEarned?: number;
  status?: string[];
  items?: string[];
  respawnIn?: number;
}

interface HudAbility {
  slot: AbilitySlot;
  key: string;
  name: string;
  description: string;
  type: "Flash" | "Rite";
  mana: number;
  cooldown: number;
  readyIn: number;
  /** Seconds the caster must stand still; 0 for an instant Flash. */
  channel: number;
  rank: number;
  maxRank: number;
  canLevel: boolean;
}

interface HudAlly {
  id: number;
  entity: EntityId;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  ultimateReady: boolean;
  ultimateRank: number;
  lane: "top" | "mid" | "bot";
  /** Seconds until the Entity respawns, 0 while alive. */
  respawnIn: number;
}

/** One row of the Tab scoreboard: both teams, read from the simulation. */
interface HudScore {
  id: number;
  team: Team;
  entity: EntityId;
  name: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  /** Total gold earned this match, not the unspent purse. */
  gold: number;
  items: number;
  alive: boolean;
  /** False when the row is a last-seen memory of an unspotted enemy. */
  visible: boolean;
}

interface Hud {
  time: number;
  wave: number;
  entity: EntityId;
  enemyEntity: EntityId;
  enemyCount: number;
  resonance: string;
  playerId: number;
  level: number;
  xp: number;
  xpNext: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  shield: number;
  autoAttack: boolean;
  attackDamage: number;
  abilityPower: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  goldEarned: number;
  /** Personal income per second, base plus Treasure items. */
  goldPerSec: number;
  items: {
    id: ShopItemId;
    name: string;
    artUrl: string;
    accent: string;
    refund: number;
    /** True while the purchase is still inside the full-refund window. */
    undo: boolean;
  }[];
  /** Active control states on the player, for the hero panel. */
  status: string[];
  alive: boolean;
  respawnIn: number;
  /** Seconds left on a recall channel, 0 when not recalling. */
  recallIn: number;
  allyNexus: number;
  enemyNexus: number;
  nexusMax: number;
  allyTowers: number;
  enemyTowers: number;
  towerCount: number;
  abilities: HudAbility[];
  /** The Rite being channelled, for the cast bar above the ability row. */
  channel: { name: string; slot: AbilitySlot; remaining: number; total: number } | null;
  abilityPoints: number;
  allies: HudAlly[];
  scoreboard: HudScore[];
  units: HudUnit[];
  feed: { id: number; text: string; tone: string }[];
}

const FACTION: Record<Faction, { color: string; glow: string }> = {
  Solari: { color: "#f2a900", glow: "rgba(242,169,0,0.35)" },
  Umbri: { color: "#a78bfa", glow: "rgba(167,139,250,0.35)" },
  Terra: { color: "#34d399", glow: "rgba(52,211,153,0.35)" },
  Aether: { color: "#38bdf8", glow: "rgba(56,189,248,0.35)" },
};

interface Settings {
  /** Quick cast (League's "quick cast"): a key casts instantly at the cursor. */
  quickCast: boolean;
  /**
   * "toaster" is the lightweight tier for weak GPUs and tablets: block units
   * instead of the rigged Hyper3D Entities, no studio lighting. "high" is the
   * default everyone else gets.
   */
  quality: SceneQuality;
  /** Arena the next match opens on. */
  mapId: MapId;
  /** Queue used last time, restored so the lobby opens on it. */
  lastMode: LobbyMode;
  /** Entity picked last time, restored in the choosing. */
  lastEntity: EntityId;
  binds: Record<BindAction, string>;
  music: boolean;
  musicVolume: number;
  /** Battle cues: casts, hits, deaths, structures and the match sting. */
  sfx: boolean;
  sfxVolume: number;
  /** Floating damage/heal numbers above the units that take the hit. */
  combatText: boolean;
}

const LOBBY_MODE_IDS: LobbyMode[] = ["solo1v1", "solo", "duo", "practice", "custom", "aram"];

const DEFAULT_SETTINGS: Settings = {
  quickCast: false,
  quality: "high",
  mapId: "sundered",
  lastMode: "solo",
  lastEntity: "vanguard",
  binds: { q: "KeyQ", w: "KeyW", e: "KeyE", r: "KeyR", attack: "KeyA", stop: "KeyS" },
  music: true,
  musicVolume: 0.35,
  sfx: true,
  sfxVolume: 0.7,
  combatText: true,
};

const SETTINGS_KEY = "glimmerfall.settings.v1";
const SESSION_KEY = "glimmerfall.session.v1";
const MATCH_KEY = "glimmerfall.match.v1";
const MATCH_TTL = 12 * 60 * 60 * 1000;

/** Everything needed to put a player back in the lane after a refresh. */
interface MatchSnapshot {
  v: 1;
  session: Session;
  world: World;
  playerId: number;
  entity: EntityId;
  match: MatchOptions;
  fillBots: boolean;
  tutorial: boolean;
  phase: "playing" | "paused" | "break";
  savedAt: number;
}

/** JSON turns -Infinity into null; put the sentinel back for the sim. */
function reviveWorld(world: World): World {
  for (const creep of world.creeps) {
    if (typeof creep.lastHitAt !== "number" || !Number.isFinite(creep.lastHitAt)) {
      creep.lastHitAt = -Infinity;
    }
  }
  // Snapshots from the previous builds predate these fields. A missing field
  // here used to throw during the first HUD render and leave a black page, so
  // every new array and champion field gets a default.
  for (const champ of world.entities) {
    if (typeof champ.goldEarned !== "number" || !Number.isFinite(champ.goldEarned)) {
      champ.goldEarned = Math.max(0, Math.round(champ.gold ?? 0));
    }
    if (typeof champ.lastCastAt !== "number" || !Number.isFinite(champ.lastCastAt)) {
      champ.lastCastAt = 0;
    }
    champ.lastCastSlot ??= "q";
    for (const key of ["slowUntil", "slowPower", "rootUntil", "silenceUntil"] as const) {
      if (typeof champ[key] !== "number" || !Number.isFinite(champ[key])) champ[key] = 0;
    }
    champ.dots ??= [];
    champ.itemBoughtAt ??= {};
    champ.critChance ??= 0;
    champ.critMultiplier ??= 1.5;
    champ.channelSlot ??= null;
    champ.channelStart ??= 0;
    champ.channelEnd ??= 0;
    champ.channelDamage ??= 0;
    champ.channelAnchor ??= { ...champ.pos };
    champ.channelAim ??= { ...champ.pos };
    if (typeof champ.goldPerSec !== "number") {
      let rate = CONFIG.gold.incomePerSecond;
      for (const id of champ.items ?? []) {
        rate += SHOP_ITEM_BY_ID[id]?.effects.goldPerSec ?? 0;
      }
      champ.goldPerSec = Math.round(rate * 1000) / 1000;
    }
    if (!champ.baseStats) {
      const def = ENTITIES[champ.entity];
      champ.baseStats = {
        maxHp: def.maxHp,
        maxMana: def.maxMana,
        attackDamage: def.attackDamage,
        abilityPower: def.abilityPower,
        armor: def.armor,
        speed: def.speed,
        attackInterval: def.attackInterval,
      };
    }
  }
  world.events = [];
  world.hubBeams = [];
  world.shots ??= [];
  world.projectiles ??= [];
  world.blasts ??= [];
  world.zones ??= [];
  world.tethers ??= [];
  world.beams ??= [];
  world.detonations ??= [];
  world.feed ??= [];
  return world;
}

function loadMatch(): MatchSnapshot | null {
  try {
    const raw = localStorage.getItem(MATCH_KEY);
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as MatchSnapshot;
    if (snapshot.v !== 1 || !snapshot.session || !snapshot.world) return null;
    if (!Array.isArray(snapshot.world.entities) || snapshot.world.entities.length === 0) {
      return null;
    }
    if (!Array.isArray(snapshot.world.nexuses) || snapshot.world.nexuses.length !== 2) {
      return null;
    }
    if (snapshot.world.over) return null;
    if (Date.now() - snapshot.savedAt > MATCH_TTL) return null;
    return { ...snapshot, world: reviveWorld(snapshot.world) };
  } catch {
    return null;
  }
}

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    return parsed && typeof parsed.name === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      quickCast:
        typeof parsed.quickCast === "boolean" ? parsed.quickCast : DEFAULT_SETTINGS.quickCast,
      quality: parsed.quality === "toaster" ? "toaster" : "high",
      mapId:
        parsed.mapId && parsed.mapId in MAPS ? (parsed.mapId as MapId) : DEFAULT_SETTINGS.mapId,
      lastMode:
        typeof parsed.lastMode === "string" &&
        LOBBY_MODE_IDS.includes(parsed.lastMode as LobbyMode)
          ? (parsed.lastMode as LobbyMode)
          : DEFAULT_SETTINGS.lastMode,
      lastEntity:
        parsed.lastEntity && parsed.lastEntity in ENTITIES
          ? (parsed.lastEntity as EntityId)
          : DEFAULT_SETTINGS.lastEntity,
      binds: { ...DEFAULT_SETTINGS.binds, ...(parsed.binds ?? {}) },
      music: typeof parsed.music === "boolean" ? parsed.music : DEFAULT_SETTINGS.music,
      musicVolume:
        typeof parsed.musicVolume === "number"
          ? Math.min(1, Math.max(0, parsed.musicVolume))
          : DEFAULT_SETTINGS.musicVolume,
      sfx: typeof parsed.sfx === "boolean" ? parsed.sfx : DEFAULT_SETTINGS.sfx,
      sfxVolume:
        typeof parsed.sfxVolume === "number"
          ? Math.min(1, Math.max(0, parsed.sfxVolume))
          : DEFAULT_SETTINGS.sfxVolume,
      combatText:
        typeof parsed.combatText === "boolean"
          ? parsed.combatText
          : DEFAULT_SETTINGS.combatText,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const ZOOM_MIN = 0.8;
const ZOOM_MAX = 1.55;
const PAUSE_MINUTES = [5, 10, 15];

/** The escape menu is three short pages instead of one long scroll. */
type PauseTab = "match" | "vote" | "settings";
const PAUSE_TABS: { id: PauseTab; label: string; hint: string }[] = [
  { id: "match", label: "Match", hint: "Resume, restart, quit" },
  { id: "vote", label: "Pause vote", hint: "Freeze the lane for everyone" },
  { id: "settings", label: "Settings", hint: "Graphics, sound, keybindings" },
];

/** Settings is split into the three pages players actually look for. */
type SettingsTab = "graphics" | "sound" | "keybindings";
const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "graphics", label: "Graphics" },
  { id: "sound", label: "Music" },
  { id: "keybindings", label: "Keybindings" },
];

function clock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = Math.floor(safe % 60);
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

/**
 * Last-seen enemy sheets. An enemy row is written only while an allied unit
 * has them in vision; unscouted enemies stay hidden and spotted ones keep the
 * numbers you last actually saw.
 */
const scoreMemory = new WeakMap<World, Map<number, HudScore>>();

function scoreboardRows(world: World): HudScore[] {
  const allies = allUnits(world).filter((unit) => unit.team === "ally" && unit.alive);
  const spotted = (champ: Unit) =>
    allies.some(
      (ally) => Math.hypot(ally.pos.x - champ.pos.x, ally.pos.z - champ.pos.z) <= VISION[ally.kind],
    );
  let memory = scoreMemory.get(world);
  if (!memory) {
    memory = new Map<number, HudScore>();
    scoreMemory.set(world, memory);
  }

  const rows: HudScore[] = [];
  for (const champ of world.entities) {
    const sheet: HudScore = {
      id: champ.id,
      team: champ.team,
      entity: champ.entity,
      name: champ.name,
      level: champ.level,
      kills: champ.kills,
      deaths: champ.deaths,
      assists: champ.assists,
      cs: champ.cs,
      gold: Math.round(champ.goldEarned),
      items: champ.items.length,
      alive: champ.alive,
      visible: true,
    };
    if (champ.team === "ally" || spotted(champ)) {
      memory.set(champ.id, sheet);
      rows.push(sheet);
      continue;
    }
    const lastSeen = memory.get(champ.id);
    if (lastSeen) rows.push({ ...lastSeen, visible: false, alive: champ.alive });
  }
  return rows;
}

function buildHud(world: World, playerId: number): Hud {
  const player = world.entities.find((champ) => champ.id === playerId)!;
  const allyNexus = world.nexuses.find((nexus) => nexus.team === "ally")!;
  const enemyNexus = world.nexuses.find((nexus) => nexus.team === "enemy")!;
  const enemy = world.entities.find((champ) => champ.team === "enemy")!;
  const towerCount = world.towers.filter((tower) => tower.team === "ally").length;

  return {
    time: world.time,
    wave: world.wave,
    entity: player.entity,
    enemyEntity: enemy.entity,
    enemyCount: world.entities.filter((champ) => champ.team === "enemy").length,
    resonance: player.name,
    playerId,
    level: player.level,
    xp: player.xp,
    xpNext: xpToNext(player.level),
    hp: Math.max(0, Math.round(player.hp)),
    maxHp: Math.round(player.maxHp),
    mana: Math.max(0, Math.round(player.mana)),
    maxMana: Math.round(player.maxMana),
    shield: Math.round(player.shield),
    autoAttack: player.autoAttack,
    attackDamage: Math.round(player.attackDamage),
    abilityPower: Math.round(player.abilityPower),
    kills: player.kills,
    deaths: player.deaths,
    assists: player.assists,
    cs: player.cs,
    gold: Math.round(player.gold),
    goldEarned: Math.round(player.goldEarned),
    goldPerSec:
      Math.round((player.goldPerSec ?? CONFIG.gold.incomePerSecond) * 10) / 10,
    status: [
      world.time < player.rootUntil ? "Rooted" : "",
      world.time < player.silenceUntil ? "Silenced" : "",
      world.time < player.slowUntil ? "Slowed" : "",
      (player.dots ?? []).some((dot) => dot.until > world.time) ? "Burning" : "",
    ].filter(Boolean),
    items: player.items.map((id) => {
      const item = SHOP_ITEM_BY_ID[id];
      const boughtAt = player.itemBoughtAt[id];
      const undo = boughtAt !== undefined && world.time - boughtAt <= SELL_UNDO_WINDOW;
      return {
        id,
        name: item.name,
        artUrl: shopItemIconUrl(item),
        accent: item.accent,
        refund: undo ? item.cost : Math.round(item.cost * SELL_REFUND_SHARE),
        undo,
      };
    }),
    alive: player.alive,
    respawnIn: player.alive ? 0 : Math.max(0, player.respawnAt - world.time),
    recallIn: player.recallAt > 0 ? Math.max(0, player.recallAt - world.time) : 0,
    allyNexus: Math.max(0, Math.round(allyNexus.hp)),
    enemyNexus: Math.max(0, Math.round(enemyNexus.hp)),
    nexusMax: Math.round(enemyNexus.maxHp),
    allyTowers: world.towers.filter((tower) => tower.team === "ally" && tower.alive).length,
    enemyTowers: world.towers.filter((tower) => tower.team === "enemy" && tower.alive).length,
    towerCount,
    abilities: ABILITY_SLOTS.map((slot) => {
      const ability = ENTITIES[player.entity].abilities[slot];
      const rank = player.ranks[slot];
      return {
        slot,
        key: slot.toUpperCase(),
        name: ability.name,
        description: ability.description,
        type: slot === "r" ? "Rite" : "Flash",
        mana: ability.mana,
        cooldown: abilityCooldown(ability, Math.max(1, rank)),
        readyIn: rank > 0 ? Math.max(0, player.cooldowns[slot] - world.time) : 0,
        channel: ability.channel ?? 0,
        rank,
        maxRank: MAX_RANK[slot],
        canLevel: player.abilityPoints > 0 && canLearnRank(slot, rank, player.level),
      };
    }),
    abilityPoints: player.abilityPoints,
    channel: player.channelSlot
      ? {
          name: ENTITIES[player.entity].abilities[player.channelSlot].name,
          slot: player.channelSlot,
          remaining: Math.max(0, player.channelEnd - world.time),
          total: Math.max(0.01, player.channelEnd - player.channelStart),
        }
      : null,
    allies: world.entities
      .filter((champ) => champ.team === player.team && champ.id !== player.id)
      .map((champ) => ({
        id: champ.id,
        entity: champ.entity,
        name: champ.name,
        level: champ.level,
        hp: Math.max(0, Math.round(champ.hp)),
        maxHp: Math.round(champ.maxHp),
        alive: champ.alive,
        ultimateRank: champ.ranks.r,
        ultimateReady: champ.alive && champ.ranks.r > 0 && champ.cooldowns.r <= world.time,
        lane: champ.laneZ === 0 ? "mid" : champ.laneZ < 0 ? "top" : "bot",
        respawnIn: champ.alive ? 0 : Math.max(0, Math.ceil(champ.respawnAt - world.time)),
      })),
    units: allUnits(world).map((unit): HudUnit => {
      const common: HudUnit = {
        id: unit.id,
        team: unit.team,
        kind: unit.kind,
        entity: unit.kind === "champion" ? unit.entity : null,
        x: unit.pos.x,
        z: unit.pos.z,
        name:
          unit.kind === "champion" || unit.kind === "creep"
            ? unit.name
            : `${unit.team === "ally" ? "Allied" : "Enemy"} ${unit.kind}`,
        hp: Math.max(0, Math.round(unit.hp)),
        maxHp: Math.round(unit.maxHp),
        alive: unit.alive,
      };
      if (unit.kind !== "champion") return common;
      return {
        ...common,
        level: unit.level,
        mana: Math.max(0, Math.round(unit.mana)),
        maxMana: Math.round(unit.maxMana),
        shield: Math.round(unit.shield),
        ad: Math.round(unit.attackDamage),
        ap: Math.round(unit.abilityPower),
        armor: Math.round(unit.armor),
        kills: unit.kills,
        deaths: unit.deaths,
        assists: unit.assists,
        cs: unit.cs,
        goldEarned: Math.round(unit.goldEarned),
        status: [
          world.time < unit.rootUntil ? "Rooted" : "",
          world.time < unit.silenceUntil ? "Silenced" : "",
          world.time < unit.slowUntil ? "Slowed" : "",
          (unit.dots ?? []).some((dot) => dot.until > world.time) ? "Burning" : "",
        ].filter(Boolean),
        items: (unit.items ?? []).map((id) => SHOP_ITEM_BY_ID[id].name),
        respawnIn: unit.alive ? 0 : Math.max(0, Math.ceil(unit.respawnAt - world.time)),
      };
    }),
    scoreboard: scoreboardRows(world),
    feed: world.feed.map((item) => ({ id: item.id, text: item.text, tone: item.tone })),
  };
}

/** Prefixes keep heals, shield absorb and mana readable at a glance. */
function combatTextLabel(amount: number, variant: CombatTextVariant): string {
  if (variant === "heal" || variant === "mana") return `+${amount}`;
  if (variant === "shield") return `−${amount}`;
  return String(amount);
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<SceneView | null>(null);
  const combatTextRef = useRef<HTMLDivElement | null>(null);
  const combatLayerRef = useRef<CombatTextLayer | null>(null);
  const worldRef = useRef<World | null>(null);
  const playerIdRef = useRef(0);
  const phaseRef = useRef<Phase>("lobby");
  const cursorRef = useRef(v2(0, 0));
  const zoomRef = useRef(1);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const settingsRef = useRef<Settings>(loadSettings());
  const targetingRef = useRef<AbilitySlot | null>(null);
  const attackModeRef = useRef(false);
  /** Highest tower-beam id already sounded, so each shot is heard once. */
  const beamSeenRef = useRef(0);

  // A refresh mid-lane restores the same match, the same Entity selection and
  // the same signed-in resonance instead of dropping back to the gate.
  const [restored] = useState<MatchSnapshot | null>(() => loadMatch());
  const [phase, setPhaseState] = useState<Phase>(
    restored ? (restored.phase === "break" ? "playing" : restored.phase) : "lobby",
  );
  const [session, setSession] = useState<Session | null>(
    () => restored?.session ?? loadSession(),
  );
  const [entity, setEntity] = useState<EntityId>(restored?.entity ?? "vanguard");
  const [fillBots, setFillBots] = useState(restored?.fillBots ?? true);
  const [hud, setHud] = useState<Hud | null>(null);
  const [settings, setSettings] = useState<Settings>(settingsRef.current);
  const [pauseTab, setPauseTab] = useState<PauseTab>("match");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("graphics");
  const [targeting, setTargetingState] = useState<AbilitySlot | null>(null);
  const [attackMode, setAttackModeState] = useState(false);
  const [castHint, setCastHint] = useState<AbilitySlot | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [graphicsNote, setGraphicsNote] = useState("");
  const [match, setMatch] = useState<MatchOptions>(
    restored?.match ?? { mode: "solo", party: [], rivals: [], fillBots: true },
  );
  const social = useSocial(session);
  const [pauseUntil, setPauseUntil] = useState<number | null>(null);
  /** A stray Esc should not end a ranked game: Quit asks once first. */
  const [quitArmed, setQuitArmed] = useState(false);
  const [breakLeft, setBreakLeft] = useState(0);
  const [tutorial, setTutorial] = useState(restored?.tutorial ?? false);
  const [history, setHistory] = useState<MatchResult[]>(() => loadHistory());
  const [record, setRecord] = useState<MatchRecord | null>(null);

  const setPhase = (next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  };

  const setTargeting = (slot: AbilitySlot | null) => {
    targetingRef.current = slot;
    setTargetingState(slot);
  };

  const setAttackMode = (next: boolean) => {
    attackModeRef.current = next;
    setAttackModeState(next);
  };

  const saveSettings = (next: Settings) => {
    settingsRef.current = next;
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // A blocked storage quota still keeps the setting for this session.
    }
  };

  // Put the player back in the exact lane they left when the tab reloads.
  useEffect(() => {
    const snapshot = restored;
    if (!snapshot) return;
    const snapshotPhase = snapshot.phase === "break" ? "playing" : snapshot.phase;
    worldRef.current = snapshot.world;
    playerIdRef.current = snapshot.playerId;
    beamSeenRef.current = snapshot.world.nextId;
    phaseRef.current = snapshotPhase;
    const player = snapshot.world.entities.find((champ) => champ.id === snapshot.playerId);
    if (!player) return;
    cursorRef.current = v2(player.pos.x + 4, player.pos.z);
    setHud(buildHud(snapshot.world, snapshot.playerId));
    sceneRef.current?.recenter();
    // The snapshot is a one-shot mount restore.
  }, [restored]);

  // Snapshot the lane every ten seconds, plus every way a tablet can hide the
  // page: iOS Safari does not always fire `beforeunload` when an app is
  // switched, so `pagehide` and a hidden document save too.
  useEffect(() => {
    if (!session) return;
    saveMatchNow();
    const id = window.setInterval(saveMatchNow, 10_000);
    const onHide = () => {
      if (document.visibilityState === "hidden") saveMatchNow();
    };
    window.addEventListener("beforeunload", saveMatchNow);
    window.addEventListener("pagehide", saveMatchNow);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("beforeunload", saveMatchNow);
      window.removeEventListener("pagehide", saveMatchNow);
      document.removeEventListener("visibilitychange", onHide);
    };
    // saveMatchNow reads the refs; these deps re-bind the snapshot identity.
  }, [session, match, fillBots, tutorial, entity, phase]);

  /**
   * Applies a graphics tier and rebuilds the arena. Mutating the tier alone
   * leaves materials compiled for the old one, so the scene drops its unit
   * views and rebuilds them under the new lighting and shadow settings.
   */
  const applyGraphics = (next: SceneQuality) => {
    saveSettings({ ...settingsRef.current, quality: next });
    setGraphicsNote(
      next === "high"
        ? "High quality applied · rigged Entities stream in as they finish."
        : "Toaster mode applied · rigged Entities hidden.",
    );
    sceneRef.current?.refreshQuality(next);
  };

  const publish = () => {
    const world = worldRef.current;
    if (!world) return;
    setHud(buildHud(world, playerIdRef.current));
  };

  const start = (nextEntity: EntityId, options: MatchOptions = match) => {
    // The arena is chosen in the lobby; both the renderer and the sim read the
    // live MAP, so rebuild the arena first and then build the world on it.
    sceneRef.current?.setMap(settingsRef.current.mapId);
    applyMap(settingsRef.current.mapId);
    const enemies = ENTITY_LIST.filter((id) => id !== nextEntity);
    const enemyEntity = enemies[Math.floor(Math.random() * enemies.length)] ?? ENTITY_LIST[1];
    // Start the two rigged models now; the lane opens while they stream in.
    preloadEntityModels([nextEntity, enemyEntity]);
    if (settingsRef.current.lastEntity !== nextEntity) {
      saveSettings({ ...settingsRef.current, lastEntity: nextEntity });
    }
    // The lobby only offers queues this arena can run, and the squad size comes
    // from the arena's queue table: 3v3 never lands on the one-road Glimmergate,
    // and a duo stays two a side.
    const squadSize = squadSizeFor(options, settingsRef.current.mapId);
    const world = createWorld(nextEntity, enemyEntity, session?.name ?? "Resonance", {
      squadSize,
      allyNames: options.party,
      enemyNames: options.mode === "custom" ? options.rivals : [],
      randomizeEntities: options.mode === "aram",
    });
    const player = championOf(world, "ally");
    worldRef.current = world;
    // Re-assert the saved tier as the lane starts: the lobby may have flipped
    // it while the arena was empty and the new views were built afterwards.
    sceneRef.current?.refreshQuality(settingsRef.current.quality);
    playerIdRef.current = player.id;
    cursorRef.current = v2(player.pos.x + 4, player.pos.z);
    beamSeenRef.current = 0;
    zoomRef.current = 1;
    sceneRef.current?.recenter();
    setTargeting(null);
    setAttackMode(false);
    setCastHint(null);
    setShopOpen(false);
    setEntity(nextEntity);
    setPhase("playing");
    setHud(buildHud(world, player.id));
  };

  const beginMatch = (options: MatchOptions) => {
    setMatch(options);
    setFillBots(options.fillBots);
    if (settingsRef.current.lastMode !== options.mode) {
      saveSettings({ ...settingsRef.current, lastMode: options.mode });
    }
    // ARAM rolls the Entity for you; there is nothing to pick, so it drops
    // straight into the lane. Every other mode opens the Entity select.
    if (options.mode === "aram") {
      const pick = ENTITY_LIST[Math.floor(Math.random() * ENTITY_LIST.length)];
      start(pick, options);
      return;
    }
    setPhase("select");
  };

  /** The tutorial is a quiet practice lane with the walkthrough panel open. */
  const startTutorial = () => {
    setTutorial(true);
    beginMatch({ mode: "practice", party: [], rivals: [], fillBots: false });
  };

  const restart = () => start(entity, match);

  /** Leaves the lane for good and returns to the lobby, keeping the session. */
  const quitGame = () => {
    setTargeting(null);
    setAttackMode(false);
    setShopOpen(false);
    setTutorial(false);
    setPauseUntil(null);
    setQuitArmed(false);
    worldRef.current = null;
    setHud(null);
    try {
      localStorage.removeItem(MATCH_KEY);
    } catch {
      // Storage may be blocked; the match is already closed in memory.
    }
    setPhase("lobby");
  };

  /** Writes the live lane to storage so a refresh can rebuild it. */
  const saveMatchNow = () => {
    const world = worldRef.current;
    const current = phaseRef.current;
    try {
      if (
        !world ||
        !session ||
        world.over ||
        (current !== "playing" && current !== "paused" && current !== "break")
      ) {
        localStorage.removeItem(MATCH_KEY);
        return;
      }
      const snapshot: MatchSnapshot = {
        v: 1,
        session,
        world,
        playerId: playerIdRef.current,
        entity,
        match,
        fillBots,
        tutorial,
        phase: current,
        savedAt: Date.now(),
      };
      localStorage.setItem(MATCH_KEY, JSON.stringify(snapshot));
    } catch {
      // A full quota never interrupts the match.
    }
  };

  const beginSession = (next: Session) => {
    setSession(next);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // Offline play still works when storage is blocked.
    }
    worldRef.current = null;
    setHud(null);
    setShopOpen(false);
    setTutorial(false);
    setPhase("lobby");
  };

  const signOut = async () => {
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(MATCH_KEY);
    } catch {
      // Storage may be blocked; the session is cleared in memory anyway.
    }
    if (session && !session.guest) {
      try {
        await signOutNow();
      } catch {
        // A failed sign-out still returns the interface to the gate.
      }
    }
    setSession(null);
    worldRef.current = null;
    setHud(null);
    setShopOpen(false);
    setTutorial(false);
    setPhase("select");
  };

  const pause = () => {
    if (phaseRef.current === "playing") {
      setTargeting(null);
      setAttackMode(false);
      setShopOpen(false);
      setPauseTab("match");
      setQuitArmed(false);
      setPhase("paused");
      saveMatchNow();
    }
  };

  const resume = () => {
    if (phaseRef.current === "paused") {
      setQuitArmed(false);
      setPhase("playing");
    }
  };

  const castNow = (slot: AbilitySlot, point: { x: number; z: number }) => {
    const world = worldRef.current;
    if (!world || phaseRef.current !== "playing") return;
    castAbility(world, playerIdRef.current, slot, point);
    publish();
  };

  /**
   * A is for attack and Q/W/E/R for casts. An unlearned ability spends the
   * first point instead of casting; after that the key either quick casts or
   * arms the click-to-aim cursor. Alt (or Alt-clicking the spell's name in the
   * HUD) skips the aim step for spells that bind to the caster: a heal, a
   * guard or a haste goes off on you the moment it is chosen.
   */
  const useAbility = (slot: AbilitySlot, selfCast = false) => {
    const world = worldRef.current;
    if (!world || phaseRef.current !== "playing") return;
    const player = world.entities.find((champ) => champ.id === playerIdRef.current);
    if (!player || !player.alive) return;

    // Casting never spends a point: Ctrl + the key (or the level-up button)
    // is the only way to learn a rank.
    if (player.ranks[slot] <= 0) {
      setCastHint(slot);
      return;
    }

    const kind = ENTITIES[player.entity].abilities[slot].kind;
    const bindsToSelf = kind === "shield" || kind === "heal" || kind === "haste";
    if (selfCast && bindsToSelf) {
      setTargeting(null);
      setAttackMode(false);
      castNow(slot, player.pos);
      return;
    }

    if (settingsRef.current.quickCast) {
      castNow(slot, cursorRef.current);
      return;
    }
    setAttackMode(false);
    setTargeting(targetingRef.current === slot ? null : slot);
  };

  const spendPoint = (slot: AbilitySlot) => {
    const world = worldRef.current;
    if (!world) return;
    if (levelAbility(world, playerIdRef.current, slot)) publish();
  };

  const purchase = (itemId: ShopItemId) => {
    const world = worldRef.current;
    if (!world) return { ok: false as const, error: "No match is in progress." };
    const result = buyItem(world, playerIdRef.current, itemId);
    if (result.ok) {
      playCue("buy");
      publish();
    }
    return result;
  };

  /** Sells an owned item back to the armory: full price for ten seconds. */
  const sell = (itemId: ShopItemId) => {
    const world = worldRef.current;
    if (!world) return { ok: false as const, error: "No match is in progress." };
    const result = sellItem(world, playerIdRef.current, itemId);
    if (result.ok) {
      playCue("buy");
      publish();
    }
    return result;
  };

  /** A: arm attack-move, show the range ring, and let the next click strike. */
  const toggleAttackMode = () => {
    const world = worldRef.current;
    const player = world?.entities.find((champ) => champ.id === playerIdRef.current);
    if (!player || !player.alive) return;
    const next = !attackModeRef.current;
    setTargeting(null);
    setAttackMode(next);
    if (next) sceneRef.current?.showAttackRange(player.range);
  };

  /** V: channel a recall; pressing it again (or any order) cancels. */
  const recall = () => {
    const world = worldRef.current;
    if (!world || phaseRef.current !== "playing") return;
    const player = world.entities.find((champ) => champ.id === playerIdRef.current);
    if (!player || !player.alive) return;
    if (player.recallAt > 0) {
      cancelRecall(player);
    } else {
      beginRecall(world, player.id);
      playCue("recall");
    }
    publish();
  };

  /** A pause vote: five, ten or fifteen minutes of frozen lane. */
  const startPauseVote = (minutes: number) => {
    if (phaseRef.current !== "playing" && phaseRef.current !== "paused") return;
    setTargeting(null);
    setPauseUntil(Date.now() + minutes * 60_000);
    setBreakLeft(minutes * 60_000);
    setPhase("break");
  };

  const resumeEarly = () => {
    setPauseUntil(null);
    if (phaseRef.current === "break") setPhase("playing");
  };

  const attackAt = (point: { x: number; z: number }, clickedId: number | null = null) => {
    const world = worldRef.current;
    if (!world || phaseRef.current !== "playing") return;
    const player = world.entities.find((champ) => champ.id === playerIdRef.current);
    if (!player || !player.alive) return;

    sceneRef.current?.showAttackRange(player.range);
    const enemyTeam: Team = player.team === "ally" ? "enemy" : "ally";
    // A model hit beats the ground point: clicking a tall rig (a guardian, for
    // instance) projects the cursor well behind the unit, out of click range.
    const clicked = findUnit(world, clickedId);
    const target =
      (clicked && clicked.alive && clicked.team !== player.team ? clicked : null) ??
      nearestUnit(world, point, enemyTeam, 5, ["champion", "minion"]) ??
      nearestUnit(world, point, enemyTeam, 3.5, ["tower", "nexus"]) ??
      // Neutral jungle guardians belong to no team, so they need their own pass.
      nearestUnit(world, point, "neutral", 4.5, ["creep"]);

    if (target) {
      // Clicking near a target orders an attack: the Entity closes only as far
      // as its own attack range, then stops to strike.
      orderAttack(world, player.id, target.id);
    } else {
      // No target: advance toward the click, but fight anything met on the way.
      orderAttackMove(world, player.id, point);
      sceneRef.current?.markMove(point);
    }
    publish();
  };

  const handleClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    if (event.button !== 0 && event.button !== 2) return;
    const world = worldRef.current;
    const scene = sceneRef.current;
    if (!world || !scene || phaseRef.current !== "playing") return;

    const player = world.entities.find((champ) => champ.id === playerIdRef.current);
    if (!player || !player.alive) return;

    // Attack mode: the click strikes what is under it instead of walking.
    if (attackModeRef.current) {
      if (event.button === 2) {
        setAttackMode(false);
        return;
      }
      const pick = scene.pick(event.clientX, event.clientY);
      cursorRef.current = pick.point;
      setAttackMode(false);
      attackAt(pick.point, pick.unitId);
      return;
    }

    // While aiming, the left click confirms the cast and the right cancels it.
    if (targetingRef.current) {
      if (event.button === 2) {
        setTargeting(null);
        return;
      }
      const pick = scene.pick(event.clientX, event.clientY);
      cursorRef.current = pick.point;
      const slot = targetingRef.current;
      setTargeting(null);
      castNow(slot, pick.point);
      scene.markMove(pick.point);
      return;
    }

    // Both buttons move; A is the attack key.
    const pick = scene.pick(event.clientX, event.clientY);
    cursorRef.current = pick.point;
    orderMove(world, player.id, pick.point);
    scene.markMove(pick.point);
    publish();
  };


  // Scene, game loop and HUD publishing.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scene = new SceneView(
      canvas,
      settingsRef.current.quality,
      settingsRef.current.mapId,
    );
    sceneRef.current = scene;
    const combatHost = combatTextRef.current;
    const combatText = combatHost ? new CombatTextLayer(combatHost) : null;
    combatLayerRef.current = combatText;
    const resize = () => scene.resize(canvas.clientWidth, canvas.clientHeight);
    resize();
    window.addEventListener("resize", resize);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const next = zoomRef.current + event.deltaY * 0.0004;
      zoomRef.current = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });

    let frame = 0;
    let last = performance.now();
    let hudClock = 0;

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const world = worldRef.current;

      if (!world) {
        scene.renderEmpty();
        return;
      }

      if (phaseRef.current === "playing") stepWorld(world, dt);

      const player = world.entities.find((champ) => champ.id === playerIdRef.current);

      // Drain one frame of combat cues. Allocation is tiny (a handful per
      // second) and keeping it here means sounds land on the exact tick that
      // dealt the damage, never on a React state change.
      if (player && phaseRef.current === "playing") {
        for (const event of world.events.splice(0, world.events.length)) {
          const distance = Math.hypot(player.pos.x - event.pos.x, player.pos.z - event.pos.z);
          const pan = Math.max(-1, Math.min(1, (event.pos.x - player.pos.x) / 26));
          const friendly = event.team === player.team;
          switch (event.type) {
            case "combatText": {
              if (!combatText || !settingsRef.current.combatText) break;
              const screen = scene.projectUnit(event.targetId, event.pos);
              if (!screen.visible) break;
              const hurt =
                event.variant === "attack" ||
                event.variant === "ability" ||
                event.variant === "true" ||
                event.variant === "crit";
              // Two axes on top of the damage type: whose side is losing the
              // health, and whether an Entity or a foot soldier did it.
              const classes = [
                hurt ? (friendly ? "side-ally" : "side-enemy") : "",
                hurt ? (event.source === "champion" ? "from-champion" : "from-minion") : "",
              ]
                .filter(Boolean)
                .join(" ");
              combatText.spawn(
                event.targetId,
                combatTextLabel(event.amount, event.variant),
                event.variant,
                screen.x,
                screen.y - 4,
                undefined,
                classes,
              );
              break;
            }
            case "cast":
              playCue("cast", { distance: friendly ? distance * 0.4 : distance, pan });
              break;
            case "riteBroken":
              // A dull cut: the lane should hear a Rite being answered.
              playCue("deny", { distance: friendly ? distance * 0.4 : distance, pan });
              break;
            case "hit":
              playCue("hit", { distance: friendly ? distance * 0.6 : distance, pan });
              break;
            case "death":
              playCue(event.kind === "minion" ? "minion" : "death", { distance, pan });
              break;
            case "towerDown":
              playCue("towerDown", { distance: distance * 0.5, pan });
              break;
            case "nexusDown":
              playCue("nexus", { distance: distance * 0.4, pan });
              break;
            case "levelUp":
              if (friendly) playCue("level", { pan });
              break;
          }
        }
      }
      const pointer =
        phaseRef.current === "playing" && pointerRef.current.active ? pointerRef.current : null;
      scene.edgePan(dt, pointer);
      if (player) {
        scene.sync(world, player.id);
        scene.setCamera(player.pos, zoomRef.current, dt);
        scene.setCursor(phaseRef.current === "playing" ? cursorRef.current : null);
        const aimSlot = phaseRef.current === "playing" ? targetingRef.current : null;
        if (aimSlot) {
          const ability = ENTITIES[player.entity].abilities[aimSlot];
          scene.setAim({
            kind: ability.kind,
            point: cursorRef.current,
            radius: ability.radius ?? 3.4,
            range: ability.range ?? ability.dash ?? 9,
            width: ability.width ?? 2,
          });
        } else {
          scene.setAim(null);
        }
      }

      // Every new tower beam cracks once, quieter with distance from you.
      if (player && phaseRef.current === "playing") {
        for (const projectile of world.projectiles) {
          if (projectile.kind !== "beam" || projectile.id <= beamSeenRef.current) continue;
          beamSeenRef.current = projectile.id;
          playTowerShot(
            Math.hypot(player.pos.x - projectile.to.x, player.pos.z - projectile.to.z),
          );
        }
      }
      scene.render(world, dt);

      hudClock += dt;
      if (hudClock >= 0.1) {
        hudClock = 0;
        if (player) setHud(buildHud(world, player.id));
      }

      if (world.over && phaseRef.current === "playing") {
        playCue(world.over === "victory" ? "victory" : "defeat");
        setShopOpen(false);
        setPhase("over");
        if (player) setHud(buildHud(world, player.id));
      }
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("wheel", onWheel);
      combatText?.dispose();
      combatLayerRef.current = null;
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    combatLayerRef.current?.setEnabled(settings.combatText);
  }, [settings.combatText]);

  useEffect(() => {
    sceneRef.current?.setQuality(settings.quality);
  }, [settings.quality]);

  // Keyboard: the four ability binds aim or quick cast, A attacks, S holds
  // fire, Esc cancels an aim then opens the pause menu.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Text fields own Space, arrows and Escape while they have focus.
      if (isTypingTarget(event.target)) return;
      const binds = settingsRef.current.binds;
      const action =
        (Object.keys(binds) as BindAction[]).find((key) => binds[key] === event.code) ?? null;

      if (event.code === "Escape") {
        if (targetingRef.current) {
          setTargeting(null);
          return;
        }
        if (attackModeRef.current) {
          setAttackMode(false);
          return;
        }
        if (phaseRef.current === "playing") pause();
        else if (phaseRef.current === "paused") resume();
        return;
      }
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
        event.preventDefault();
        if (event.code === "Space") sceneRef.current?.recenter();
      }
      if (phaseRef.current !== "playing") return;
      if (event.code === "KeyB") {
        event.preventDefault();
        setShopOpen((open) => !open);
        return;
      }
      if (event.code === "KeyV") {
        event.preventDefault();
        recall();
        return;
      }

      // Ctrl (or Cmd) + Q/W/E/R spends a point on that ability.
      if ((event.ctrlKey || event.metaKey) && action) {
        if (action === "q" || action === "w" || action === "e" || action === "r") {
          event.preventDefault();
          spendPoint(action);
        }
        return;
      }
      if (action === "attack") {
        event.preventDefault();
        toggleAttackMode();
        return;
      }
      if (action === "stop") {
        setAttackMode(false);
        const world = worldRef.current;
        const player = world?.entities.find((champ) => champ.id === playerIdRef.current);
        if (player) clearOrder(player);
        return;
      }
      if (action) {
        event.preventDefault();
        useAbility(action, event.altKey);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // The unlearned hint fades after a moment.
  useEffect(() => {
    if (!castHint) return;
    const id = window.setTimeout(() => setCastHint(null), 2200);
    return () => window.clearTimeout(id);
  }, [castHint]);

  // Music: the lobby, the choosing and the battle each loop their own track.
  useEffect(() => {
    configureMusic(settings.music, settings.musicVolume);
  }, [settings.music, settings.musicVolume]);

  useEffect(() => {
    configureSfx(settings.sfx, settings.sfxVolume);
  }, [settings.sfx, settings.sfxVolume]);

  // Warm the eight portraits while the gate and the lobby are on screen.
  useEffect(() => {
    preloadEntityArt();
  }, []);

  useEffect(() => {
    // The gate has no session yet, so it keeps the lobby rotation: music is
    // already playing before anyone signs in.
    const scene: MusicScene = !session
      ? "lobby"
      : phase === "select"
        ? "select"
        : phase === "lobby"
          ? "lobby"
          : "battle";
    playScene(scene);
  }, [session, phase]);

  // Break countdown: the loop is frozen while `phase` is "break".
  useEffect(() => {
    if (phase !== "break" || pauseUntil === null) return;
    const tick = () => {
      const left = Math.max(0, pauseUntil - Date.now());
      setBreakLeft(left);
      if (left <= 0) {
        setPauseUntil(null);
        if (phaseRef.current === "break") setPhase("playing");
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [phase, pauseUntil]);

  // Touch: a tap still arrives as a click, but a tablet has no wheel and no
  // right-click. Two pointers pinch the camera zoom and drag the view, and the
  // Cancel button in the HUD is the touch answer to right-click while a spell
  // is armed.
  const touchRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; zoom: number; cx: number; cy: number } | null>(null);

  const onCanvasPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType !== "touch") return;
    touchRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchRef.current.size === 2) {
      const [a, b] = [...touchRef.current.values()];
      pinchRef.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        zoom: zoomRef.current,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
      };
    }
  };

  const onCanvasPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType !== "touch" || !touchRef.current.has(event.pointerId)) return;
    touchRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pinch = pinchRef.current;
    if (!pinch || touchRef.current.size < 2) return;
    const [a, b] = [...touchRef.current.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    // Both fingers travel together: that is a pan, so the map follows them.
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const step = 0.055 / Math.max(0.6, zoomRef.current);
    sceneRef.current?.panBy(-(cx - pinch.cx) * step, -(cy - pinch.cy) * step);
    pinch.cx = cx;
    pinch.cy = cy;
    if (pinch.dist < 8) return;
    const next = pinch.zoom * (dist / pinch.dist);
    zoomRef.current = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
  };

  const onCanvasPointerEnd = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType !== "touch") return;
    touchRef.current.delete(event.pointerId);
    if (touchRef.current.size < 2) pinchRef.current = null;
  };

  // The account's win and loss record, shown in the lobby beside the name.
  useEffect(() => {
    if (!session || session.guest) {
      setRecord(null);
      return;
    }
    return subscribeMatchRecord(session.uid, setRecord);
  }, [session]);

  // A finished match leaves a local history entry, and on a verified account
  // one increment on the server record. Both are best effort: a failure never
  // reaches the result screen.
  const resultKeyRef = useRef("");
  useEffect(() => {
    if (phase !== "over") return;
    const world = worldRef.current;
    if (!world?.over) return;
    const key = `${world.over}:${Math.round(world.time)}`;
    if (resultKeyRef.current === key) return;
    resultKeyRef.current = key;
    const entry: MatchResult = {
      mode: match.mode,
      map: settingsRef.current.mapId,
      entity,
      win: world.over === "victory",
      kills: hud?.kills ?? 0,
      deaths: hud?.deaths ?? 0,
      seconds: Math.round(world.time),
      at: Date.now(),
    };
    setHistory(addResult(entry));
    if (session && !session.guest) {
      void recordMatch(session.uid, entry.win).catch(() => undefined);
    }
  }, [phase, hud, match.mode, entity, session]);

  const onCanvasMove = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    pointerRef.current = { x: event.clientX, y: event.clientY, active: true };
    const scene = sceneRef.current;
    if (!scene) return;
    const pick = scene.pick(event.clientX, event.clientY);
    cursorRef.current = pick.point;
  };

  return (
    <div className={`shell phase-${phase}`}>
      <canvas
        ref={canvasRef}
        className="view"
        onMouseDown={handleClick}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerEnd}
        onPointerCancel={onCanvasPointerEnd}
        onMouseMove={onCanvasMove}
        onMouseLeave={() => {
          pointerRef.current = { x: 0, y: 0, active: false };
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div className="combat-text-layer" ref={combatTextRef} aria-hidden="true" />

      {session && phase === "playing" && (targeting || attackMode) && (
        <button
          className="cast-cancel"
          onPointerDown={(event) => {
            event.stopPropagation();
            setTargeting(null);
            setAttackMode(false);
          }}
        >
          Cancel
        </button>
      )}

      {!session && <EntryGate onReady={beginSession} />}

      {session && hud && phase !== "select" && (
        <HudView
          hud={hud}
          settings={settings}
          targeting={targeting}
          attackMode={attackMode}
          shopOpen={shopOpen}
          onToggleShop={() => setShopOpen((open) => !open)}
          onCast={useAbility}
          onLevel={spendPoint}
          onPauseVote={startPauseVote}
          onRecall={recall}
          sfxEnabled={settings.sfx}
          onToggleSfx={() => saveSettings({ ...settings, sfx: !settings.sfx })}
        />
      )}

      {session && hud && (
        <Shop
          open={shopOpen}
          gold={hud.gold}
          goldPerSec={hud.goldPerSec}
          entity={hud.entity}
          dead={!hud.alive}
          owned={hud.items}
          onBuy={purchase}
          onSell={sell}
          onClose={() => setShopOpen(false)}
        />
      )}

      {session && phase === "lobby" && (
        <LobbyView
          session={session}
          social={social}
          quality={settings.quality}
          onQuality={applyGraphics}
          music={settings.music}
          onMusic={(enabled) => saveSettings({ ...settings, music: enabled })}
          musicVolume={settings.musicVolume}
          onMusicVolume={(next) => saveSettings({ ...settings, musicVolume: next })}
          sfx={settings.sfx}
          onSfx={(enabled) => saveSettings({ ...settings, sfx: enabled })}
          sfxVolume={settings.sfxVolume}
          onSfxVolume={(next) => saveSettings({ ...settings, sfxVolume: next })}
          quickCast={settings.quickCast}
          onQuickCast={(enabled) => saveSettings({ ...settings, quickCast: enabled })}
          combatText={settings.combatText}
          onCombatText={(enabled) => saveSettings({ ...settings, combatText: enabled })}
          binds={settings.binds}
          onBinds={(binds) => saveSettings({ ...settings, binds })}
          mapId={settings.mapId}
          onMap={(mapId) => {
            saveSettings({ ...settings, mapId });
            sceneRef.current?.setMap(mapId);
          }}
          onQueue={beginMatch}
          onTutorial={startTutorial}
          onSignOut={() => void signOut()}
          lastMode={settings.lastMode}
          history={history}
          record={record}
        />
      )}

      {session && tutorial && phase === "playing" && (
        <Tutorial onClose={() => setTutorial(false)} />
      )}

      {session && phase === "select" && (
        <EntitySelect
          session={session}
          party={match.party}
          fillBots={fillBots}
          onToggleBots={() => setFillBots((value) => !value)}
          initial={settings.lastEntity}
          onPick={start}
          onBack={() => setPhase("lobby")}
          onSignOut={() => void signOut()}
        />
      )}

      {phase === "paused" && (
        <div className="overlay narrow pause-overlay">
          <div className="panel wide pause-panel">
            <GlimmerMark size={34} className="panel-mark" />
            <h2 className="eyebrow">The crossing holds its breath</h2>
            <h1 className="panel-title">Paused</h1>
            <p className="muted">
              {clock(hud?.time ?? 0)} · {hud?.kills ?? 0} kills · {hud?.cs ?? 0} minions
            </p>
            <div className="pause-tabs" role="tablist" aria-label="Pause menu">
              {PAUSE_TABS.map((entry) => (
                <button
                  key={entry.id}
                  role="tab"
                  aria-selected={pauseTab === entry.id}
                  className={`pause-tab ${pauseTab === entry.id ? "on" : ""}`}
                  onClick={() => setPauseTab(entry.id)}
                >
                  <b>{entry.label}</b>
                  <small>{entry.hint}</small>
                </button>
              ))}
            </div>
            <div className={`pause-quit-row ${quitArmed ? "armed" : ""}`}>
              {quitArmed ? (
                <>
                  <button className="cta pause-quit" onClick={quitGame}>
                    Confirm quit
                  </button>
                  <button className="ghost small-btn" onClick={() => setQuitArmed(false)}>
                    Keep playing
                  </button>
                  <small>The match is dropped and the lane is lost. Nothing is saved.</small>
                </>
              ) : (
                <>
                  <button className="ghost pause-quit" onClick={() => setQuitArmed(true)}>
                    Quit game
                  </button>
                  <small>Leave the lane and return to the lobby. Your session stays signed in.</small>
                </>
              )}
            </div>
            <div className="pause-pane">
              {pauseTab === "match" && (
              <section className="pause-section">
                <h3>Match</h3>
                <div className="button-row pause-actions">
                  <button className="cta" onClick={resume}>
                    Resume
                  </button>
                  <button className="ghost" onClick={restart}>
                    Restart
                  </button>
                </div>
                <p className="muted small">
                  {clock(hud?.time ?? 0)} played · {hud?.kills ?? 0} kills · {hud?.cs ?? 0}{" "}
                  minions · Esc also resumes.
                </p>
              </section>
              )}
              {pauseTab === "vote" && (
              <section className="pause-section">
                <h3>Pause vote</h3>
                <p className="muted small">
                  Bots cannot vote, so your vote carries. The crossing freezes for the whole
                  break.
                </p>
                <div className="vote-row">
                  {PAUSE_MINUTES.map((minutes) => (
                    <button
                      key={minutes}
                      className="ghost small-btn"
                      onClick={() => startPauseVote(minutes)}
                    >
                      {minutes} min
                    </button>
                  ))}
                </div>
              </section>
              )}
              {pauseTab === "settings" && (
              <section className="pause-section">
                <h3>Settings</h3>
                <div className="settings-subtabs" role="tablist" aria-label="Settings pages">
                  {SETTINGS_TABS.map((entry) => (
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

                {settingsTab === "graphics" && (
                  <>
                    <div className="setting-row">
                      <div>
                        <b>Graphics</b>
                        <small>
                          {settings.quality === "toaster"
                            ? "Toaster mode: block units, no Hyper3D models, no studio lighting."
                            : "High quality PC: rigged Hyper3D Entities and studio lighting."}
                        </small>
                      </div>
                      <div className="quality-picker">
                        <button
                          className={`quality-option ${settings.quality === "high" ? "on" : ""}`}
                          aria-pressed={settings.quality === "high"}
                          onClick={() => applyGraphics("high")}
                        >
                          High quality PC
                        </button>
                        <button
                          className={`quality-option ${settings.quality === "toaster" ? "on" : ""}`}
                          aria-pressed={settings.quality === "toaster"}
                          onClick={() => applyGraphics("toaster")}
                        >
                          Toaster mode
                        </button>
                      </div>
                    </div>
                    <p className="muted small">
                      {graphicsNote || "Switching never reloads · rigged models stream in as they finish."}
                    </p>
                    <div className="setting-row">
                      <div>
                        <b>Quick cast</b>
                        <small>
                          Keys cast instantly at the cursor. Off: choose the spell, then click to
                          aim.
                        </small>
                      </div>
                      <button
                        className={`switch ${settings.quickCast ? "on" : ""}`}
                        role="switch"
                        aria-checked={settings.quickCast}
                        aria-label="Quick cast"
                        onClick={() => saveSettings({ ...settings, quickCast: !settings.quickCast })}
                      >
                        <span />
                      </button>
                    </div>
                    <div className="setting-row">
                      <div>
                        <b>Combat text</b>
                        <small>
                          Floating damage, healing and shield numbers above the units that take
                          the hit.
                        </small>
                      </div>
                      <button
                        className={`switch ${settings.combatText ? "on" : ""}`}
                        role="switch"
                        aria-checked={settings.combatText}
                        aria-label="Combat text"
                        onClick={() =>
                          saveSettings({ ...settings, combatText: !settings.combatText })
                        }
                      >
                        <span />
                      </button>
                    </div>
                  </>
                )}

                {settingsTab === "sound" && (
                  <>
                    <div className="setting-row">
                      <div>
                        <b>Music</b>
                        <small>
                          {settings.music
                            ? "Before the Road, The Choosing, The Sundered Road."
                            : "Muted. The three tracks stay loaded."}
                        </small>
                      </div>
                      <button
                        className={`switch ${settings.music ? "on" : ""}`}
                        role="switch"
                        aria-checked={settings.music}
                        aria-label="Music"
                        onClick={() => saveSettings({ ...settings, music: !settings.music })}
                      >
                        <span />
                      </button>
                    </div>
                    <div className="setting-row">
                      <div>
                        <b>Music volume</b>
                        <small>{Math.round(settings.musicVolume * 100)}%</small>
                      </div>
                      <input
                        className="volume-slider"
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={settings.musicVolume}
                        aria-label="Music volume"
                        onChange={(event) =>
                          saveSettings({ ...settings, musicVolume: Number(event.target.value) })
                        }
                      />
                    </div>
                    <div className="setting-row">
                      <div>
                        <b>Battle sound</b>
                        <small>
                          {settings.sfx
                            ? "Casts, impacts, deaths, towers and the match sting."
                            : "Battle sound muted. Music is unaffected."}
                        </small>
                      </div>
                      <button
                        className={`switch ${settings.sfx ? "on" : ""}`}
                        role="switch"
                        aria-checked={settings.sfx}
                        aria-label="Battle sound"
                        onClick={() => saveSettings({ ...settings, sfx: !settings.sfx })}
                      >
                        <span />
                      </button>
                    </div>
                    <div className="setting-row">
                      <div>
                        <b>Battle sound volume</b>
                        <small>{Math.round(settings.sfxVolume * 100)}%</small>
                      </div>
                      <input
                        className="volume-slider"
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={settings.sfxVolume}
                        aria-label="Sound effect volume"
                        onChange={(event) =>
                          saveSettings({ ...settings, sfxVolume: Number(event.target.value) })
                        }
                      />
                    </div>
                  </>
                )}

                {settingsTab === "keybindings" && (
                  <Keybindings
                    binds={settings.binds}
                    onChange={(binds) => saveSettings({ ...settings, binds })}
                  />
                )}

                <p className="muted small">
                  Esc cancels an aim and closes this menu. Wheel zooms, Space recentres, screen
                  edges pan.
                </p>
              </section>
              )}
            </div>
          </div>
        </div>
      )}

      {phase === "break" && (
        <div className="overlay narrow break-overlay">
          <div className="panel">
            <h2 className="eyebrow">Pause vote passed</h2>
            <h1 className="panel-title">Break</h1>
            <p className="break-clock">{clock(breakLeft / 1000)}</p>
            <p className="muted">
              The crossing is frozen. Minions wait, cooldowns wait, the Nexus waits.
            </p>
            <div className="button-row">
              <button className="cta" onClick={resumeEarly}>
                Resume now
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === "over" && hud && (
        <div className={`overlay ${hud.allyNexus <= 0 ? "defeat" : "victory"}`}>
          <div className="panel wide">
            <GlimmerMark size={38} className="panel-mark" />
            <h2 className="eyebrow">{hud.enemyNexus <= 0 ? "Nexus shattered" : "Your Nexus fell"}</h2>
            <h1 className="panel-title">{hud.enemyNexus <= 0 ? "Victory" : "Defeat"}</h1>
            <p className="muted">
              {hud.resonance} · {ENTITIES[hud.entity].name} vs{" "}
              {hud.enemyCount > 1 ? `${hud.enemyCount} Entities` : ENTITIES[hud.enemyEntity].name} ·{" "}
              {clock(hud.time)}
            </p>
            <div className="score-strip">
              <div>
                <span className="score-num">{hud.kills}</span>
                <span className="score-label">kills</span>
              </div>
              <div>
                <span className="score-num">{hud.deaths}</span>
                <span className="score-label">deaths</span>
              </div>
              <div>
                <span className="score-num">{hud.assists}</span>
                <span className="score-label">assists</span>
              </div>
              <div>
                <span className="score-num">{hud.cs}</span>
                <span className="score-label">minions</span>
              </div>
              <div>
                <span className="score-num">{hud.level}</span>
                <span className="score-label">level</span>
              </div>
              <div>
                <span className="score-num">{hud.goldEarned}</span>
                <span className="score-label">gold earned</span>
              </div>
            </div>
            <div className="button-row">
              <button className="cta" onClick={restart}>
                Play again
              </button>
              <button className="ghost" onClick={quitGame}>
                Return to lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const VISION: Record<Unit["kind"], number> = {
  champion: 13,
  minion: 8,
  tower: 14,
  nexus: 16,
  creep: 11,
};

const mmLeft = (x: number) => ((x - MAP.minX) / (MAP.maxX - MAP.minX)) * 100;
const mmTop = (z: number) => ((z - MAP.minZ) / (MAP.maxZ - MAP.minZ)) * 100;

/** Enemy units only appear while an allied unit can see them. */
function litByAllies(unit: HudUnit, units: HudUnit[]): boolean {
  if (unit.team === "ally") return true;
  return units.some(
    (ally) =>
      ally.team === "ally" && Math.hypot(ally.x - unit.x, ally.z - unit.z) <= VISION[ally.kind],
  );
}

function HudView({
  hud,
  settings,
  targeting,
  attackMode,
  shopOpen,
  onToggleShop,
  onCast,
  onLevel,
  onPauseVote,
  onRecall,
  sfxEnabled,
  onToggleSfx,
}: {
  hud: Hud;
  settings: Settings;
  targeting: AbilitySlot | null;
  attackMode: boolean;
  shopOpen: boolean;
  onToggleShop: () => void;
  onCast: (slot: AbilitySlot, selfCast?: boolean) => void;
  onLevel: (slot: AbilitySlot) => void;
  onPauseVote: (minutes: number) => void;
  onRecall: () => void;
  sfxEnabled: boolean;
  onToggleSfx: () => void;
}) {
  const [voteOpen, setVoteOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [models, setModels] = useState(() => modelLoadState());

  useEffect(() => subscribeModelLoad(() => setModels(modelLoadState())), []);
  const hpRatio = hud.maxHp > 0 ? hud.hp / hud.maxHp : 0;
  const manaRatio = hud.maxMana > 0 ? hud.mana / hud.maxMana : 0;
  const xpRatio = hud.xpNext > 0 ? Math.min(1, hud.xp / hud.xpNext) : 1;
  const xpRemaining = Math.max(0, hud.xpNext - hud.xp);
  const maxLevel = hud.level >= CONFIG.maxLevel;
  const def = ENTITIES[hud.entity];
  const fogRef = useRef<HTMLCanvasElement | null>(null);
  /** Which portrait is expanded in the target card, if any. */
  const [inspectId, setInspectId] = useState<number | null>(null);

  const roster = hud.units.filter((unit) => unit.kind === "champion");
  const rosterAllies = roster.filter((unit) => unit.team === "ally");
  const rosterEnemies = roster.filter(
    (unit) => unit.team === "enemy" && litByAllies(unit, hud.units),
  );
  const inspected = inspectId === null ? null : roster.find((unit) => unit.id === inspectId) ?? null;
  const inspectDef = inspected?.entity ? ENTITIES[inspected.entity] : null;
  const inspectHp = inspected && inspected.maxHp > 0 ? inspected.hp / inspected.maxHp : 0;
  const inspectMana =
    inspected && inspected.maxMana ? (inspected.mana ?? 0) / inspected.maxMana : 0;

  // Fog of war: darken the map, then punch soft vision holes around allies.
  // Tab toggles the scoreboard while the lane is live. Prevent the browser's
  // focus ring from cycling the HUD controls instead.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Tab" || isTypingTarget(event.target)) return;
      event.preventDefault();
      setBoardOpen((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const canvas = fogRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const { width, height } = canvas;
    const scaleX = width / (MAP.maxX - MAP.minX);
    const scaleY = height / (MAP.maxZ - MAP.minZ);
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, width, height);
    context.fillStyle = "rgba(2, 5, 9, 0.78)";
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = "destination-out";
    for (const unit of hud.units) {
      if (unit.team !== "ally") continue;
      const cx = (unit.x - MAP.minX) * scaleX;
      const cy = (unit.z - MAP.minZ) * scaleY;
      const radius = VISION[unit.kind] * scaleX;
      const gradient = context.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius);
      gradient.addColorStop(0, "rgba(0, 0, 0, 1)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalCompositeOperation = "source-over";
  }, [hud.units]);

  return (
    <div className="hud">
      <div className="topbar">
        <div className="roster ally-roster" aria-label="Allied Entities — click to inspect">
          {rosterAllies.map((unit) => {
            const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0;
            return (
              <button
                key={unit.id}
                className={`roster-unit ally ${inspected?.id === unit.id ? "on" : ""} ${
                  unit.alive ? "" : "down"
                }`}
                onClick={() => setInspectId(inspected?.id === unit.id ? null : unit.id)}
                title={`${unit.name} · level ${unit.level}`}
                aria-pressed={inspected?.id === unit.id}
              >
                {unit.entity && <EntityArt id={unit.entity} />}
                {!unit.alive && (
                  <span className="roster-respawn" aria-hidden="true">
                    {Math.ceil(unit.respawnIn ?? 0)}
                  </span>
                )}
                <span className="roster-level">{unit.level}</span>
                <span className="roster-hp">
                  <i style={{ width: `${ratio * 100}%` }} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="match-clock">
          <GlimmerMark size={17} className="clock-mark" />
          <span className="clock">{clock(hud.time)}</span>
          <span className="wave">wave {hud.wave}</span>
          <span className="gold-chip" title={`Personal gold · +${hud.goldPerSec}/s`}>
            <i /> {hud.gold}g
          </span>
          <span className="gold-rate">+{hud.goldPerSec.toFixed(1)}/s</span>
        </div>

        <div className="roster enemy-roster" aria-label="Enemies in sight — click to inspect">
          {rosterEnemies.length === 0 && (
            <span className="roster-empty">no enemies in sight</span>
          )}
          {rosterEnemies.map((unit) => {
            const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0;
            return (
              <button
                key={unit.id}
                className={`roster-unit enemy ${inspected?.id === unit.id ? "on" : ""} ${
                  unit.alive ? "" : "down"
                }`}
                onClick={() => setInspectId(inspected?.id === unit.id ? null : unit.id)}
                title={`${unit.name} · level ${unit.level}`}
                aria-pressed={inspected?.id === unit.id}
              >
                {unit.entity && <EntityArt id={unit.entity} />}
                {!unit.alive && (
                  <span className="roster-respawn" aria-hidden="true">
                    {Math.ceil(unit.respawnIn ?? 0)}
                  </span>
                )}
                <span className="roster-level">{unit.level}</span>
                <span className="roster-hp">
                  <i style={{ width: `${ratio * 100}%` }} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {inspected && inspectDef && (
        <aside className={`inspect-card ${inspected.team}`} aria-live="polite">
          <header className="inspect-head">
            <span className="inspect-art">
              <EntityArt id={inspectDef.id} />
            </span>
            <div>
              <b>{inspected.name}</b>
              <small>{inspectDef.name}</small>
            </div>
            <button
              className="inspect-close"
              onClick={() => setInspectId(null)}
              aria-label="Close target info"
            >
              ×
            </button>
          </header>

          <div className="inspect-bars">
            <span className="inspect-bar hp">
              <i style={{ width: `${inspectHp * 100}%` }} />
            </span>
            <span className="inspect-bar mana">
              <i style={{ width: `${inspectMana * 100}%` }} />
            </span>
          </div>
          <div className="inspect-vitals">
            <span>
              <b>{inspected.hp}</b> / {inspected.maxHp} HP
            </span>
            <span>
              <b>{inspected.mana ?? 0}</b> / {inspected.maxMana ?? 0} mana
            </span>
            <span>
              level <b>{inspected.level}</b>
            </span>
          </div>

          <div className="inspect-stats">
            <span>
              AD <b>{inspected.ad}</b>
            </span>
            <span>
              AP <b>{inspected.ap}</b>
            </span>
            <span>
              armor <b>{inspected.armor}</b>
            </span>
          </div>

          {inspected.status && inspected.status.length > 0 && (
            <div className="status-row">
              {inspected.status.map((status) => (
                <span key={status} className="status-chip">
                  {status}
                </span>
              ))}
            </div>
          )}

          {!inspected.alive && (
            <p className="inspect-down">
              Down · back in {inspected.respawnIn ?? 0}s
            </p>
          )}

          <div className="inspect-record">
            <span>
              <b>
                {inspected.kills} / {inspected.deaths} / {inspected.assists}
              </b>
              <small>K / D / A</small>
            </span>
            <span>
              <b>{inspected.cs}</b>
              <small>minions</small>
            </span>
            <span>
              <b>{inspected.goldEarned}</b>
              <small>earned</small>
            </span>
          </div>

          {inspected.items && inspected.items.length > 0 && (
            <div className="inspect-items">
              {inspected.items.map((name) => (
                <i key={name}>{name}</i>
              ))}
            </div>
          )}
        </aside>
      )}

      <div className="feed">
        {hud.feed.map((item) => (
          <span key={item.id} className={`feed-item ${item.tone}`}>
            {item.text}
          </span>
        ))}
      </div>

      <div className="hud-tools" aria-label="Battle controls">
        <button
          className={`hud-tool ${shopOpen ? "on" : ""}`}
          onClick={onToggleShop}
          title="Armory · B"
          aria-label="Armory"
        >
          <ArmoryIcon />
        </button>
        <button
          className={`hud-tool ${boardOpen ? "on" : ""}`}
          aria-pressed={boardOpen}
          onClick={() => setBoardOpen((open) => !open)}
          title="Scoreboard · Tab"
          aria-label="Scoreboard"
        >
          <BoardIcon />
        </button>
        <button
          className={`hud-tool ${hud.recallIn > 0 ? "on" : ""}`}
          onClick={onRecall}
          disabled={!hud.alive}
          title="Recall · V"
          aria-label="Recall"
        >
          <RecallIcon />
          {hud.recallIn > 0 && <span className="hud-tool-count">{Math.ceil(hud.recallIn)}</span>}
        </button>
        <button
          className={`hud-tool ${sfxEnabled ? "" : "off"}`}
          aria-pressed={sfxEnabled}
          title={sfxEnabled ? "Mute battle sound" : "Unmute battle sound"}
          aria-label={sfxEnabled ? "Mute battle sound" : "Unmute battle sound"}
          onClick={onToggleSfx}
        >
          {sfxEnabled ? <SoundOnIcon /> : <SoundOffIcon />}
        </button>
        <div className="vote-wrap">
          <button
            className={`hud-tool ${voteOpen ? "on" : ""}`}
            onClick={() => setVoteOpen((open) => !open)}
            title="Pause vote"
            aria-label="Pause vote"
          >
            <PauseIcon />
          </button>
          {voteOpen && (
            <div className="vote-pop">
              <span>Freeze the crossing for</span>
              <div className="vote-row">
                {PAUSE_MINUTES.map((minutes) => (
                  <button
                    key={minutes}
                    className="ghost small-btn"
                    onClick={() => {
                      setVoteOpen(false);
                      onPauseVote(minutes);
                    }}
                  >
                    {minutes} min
                  </button>
                ))}
              </div>
              <small>Bots cannot vote; your vote carries.</small>
            </div>
          )}
        </div>
        {models.pending > 0 && (
          <span
            className="hud-tool rigs"
            title="Rigged Hyper3D models are streaming in. Block models stand in until each one is ready."
          >
            {models.ready}/{models.requested}
          </span>
        )}
      </div>

      {!hud.alive && (
        <div className="respawn">
          <span className="eyebrow">Slain</span>
          <span className="respawn-count">{Math.ceil(hud.respawnIn)}</span>
          <span className="muted small">returning to the Nexus</span>
        </div>
      )}

      {hud.alive && hud.recallIn > 0 && (
        <div className="recall-channel" role="status" aria-live="polite">
          <span className="eyebrow">Recalling to base</span>
          <div className="recall-track">
            <i
              style={{
                width: `${Math.max(
                  0,
                  100 - (hud.recallIn / CONFIG.recall.channel) * 100,
                )}%`,
              }}
            />
          </div>
          <small>{Math.ceil(hud.recallIn)}s · any order or hit cancels</small>
        </div>
      )}

      {boardOpen && (
        <div className="scoreboard" role="dialog" aria-label="Scoreboard">
          <header className="scoreboard-head">
            <div>
              <p className="eyebrow">{MAP.name}</p>
              <h2>Scoreboard</h2>
            </div>
            <button className="ghost small-btn" onClick={() => setBoardOpen(false)}>
              Close · Tab
            </button>
          </header>
          {(["ally", "enemy"] as Team[]).map((team) => (
            <section className={`scoreboard-team ${team}`} key={team}>
              <div className="scoreboard-row scoreboard-labels">
                <span>Entity</span>
                <span>Lv</span>
                <span>K</span>
                <span>D</span>
                <span>A</span>
                <span>CS</span>
                <span>Earned</span>
                <span>Items</span>
              </div>
              {hud.scoreboard
                .filter((champ) => champ.team === team)
                .map((champ) => (
                  <div
                    key={champ.id}
                    className={`scoreboard-row ${champ.id === hud.playerId ? "you" : ""} ${
                      champ.alive ? "" : "dead"
                    } ${champ.visible ? "" : "last-seen"}`}
                    title={champ.visible ? undefined : "Last seen by your team"}
                  >
                    <span className="score-name">
                      <EntityArt id={champ.entity} />
                      <span>
                        <b>{champ.name}</b>
                        <small>{ENTITIES[champ.entity].name}</small>
                      </span>
                    </span>
                    <span>{champ.level}</span>
                    <span>{champ.kills}</span>
                    <span>{champ.deaths}</span>
                    <span>{champ.assists}</span>
                    <span>{champ.cs}</span>
                    <span>{champ.gold}</span>
                    <span>{champ.items}</span>
                  </div>
                ))}
            </section>
          ))}
          <p className="scoreboard-foot">
            <span className="legend">
              <i className="legend-swatch" /> dimmed = last seen, not live
            </span>
            <span>
              Tab closes · enemy rows show only what your team has spotted, and gold counts
              everything earned, not the unspent purse.
            </span>
          </p>
        </div>
      )}

      <div className="bottom">
        <div className="player-stack">
          {hud.allies.length > 0 && (
            <div className="team-panel" aria-label="Allied Entities">
              {hud.allies.map((ally) => (
                <div key={ally.id} className={`ally-card ${ally.alive ? "" : "down"}`}>
                  <div className="ally-portrait">
                    <EntityArt id={ally.entity} alt={ENTITIES[ally.entity].name} />
                    <span
                      className={`ult-orb ${ally.ultimateReady ? "ready" : ""}`}
                      title={
                        ally.ultimateRank <= 0
                          ? "Rite unlearned"
                          : ally.ultimateReady
                            ? "Rite ready"
                            : "Rite recharging"
                      }
                    />
                    <span className="ally-level">{ally.level}</span>
                    {!ally.alive && (
                      <span className="ally-respawn" aria-label={`Respawning in ${ally.respawnIn}s`}>
                        {ally.respawnIn}
                      </span>
                    )}
                  </div>
                  <div className="ally-bars">
                    <span className="ally-name">{ENTITIES[ally.entity].name}</span>
                    <div className="ally-hp">
                      <i style={{ width: `${(ally.hp / Math.max(1, ally.maxHp)) * 100}%` }} />
                    </div>
                    <span className="ally-lane">{ally.alive ? ally.lane : "respawning"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="hero-panel">
          <div className="portrait" style={{ borderColor: FACTION[def.faction].color }}>
            {def.name.slice(0, 1)}
            <span className="level">{hud.level}</span>
          </div>
          <div className="hero-info">
            <div className="hero-line">
              <span className="hero-name">{hud.resonance}</span>
            </div>
            <span className="hero-sub">
              {def.name} · {def.faction}
            </span>
            {hud.status.length > 0 && (
              <div className="status-row" aria-live="polite">
                {hud.status.map((status) => (
                  <span key={status} className={`status-chip ${status.toLowerCase()}`}>
                    {status}
                  </span>
                ))}
              </div>
            )}
            {hud.items.length > 0 && (
              <div className="item-strip" aria-label="Owned items">
                {hud.items.map((item) => (
                  <img
                    key={item.id}
                    src={item.artUrl}
                    alt={item.name}
                    title={item.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    style={{ borderColor: item.accent }}
                  />
                ))}
              </div>
            )}
            <div className="bar hp">
              <i style={{ width: `${hpRatio * 100}%` }} />
              {hud.shield > 0 && <b style={{ width: `${Math.min(100, (hud.shield / hud.maxHp) * 100)}%` }} />}
              <span className="bar-text">
                {hud.hp} / {hud.maxHp}
                {hud.shield > 0 ? ` (+${hud.shield})` : ""}
              </span>
            </div>
            <div className="bar mana">
              <i style={{ width: `${manaRatio * 100}%` }} />
              <span className="bar-text">
                {hud.mana} / {hud.maxMana}
              </span>
            </div>
            <div className="xp-tracker">
              <div className="xp-head">
                <span>Experience</span>
                <b>{maxLevel ? "Max level" : `Level ${hud.level}`}</b>
              </div>
              <div className="bar xp">
                <i style={{ width: `${xpRatio * 100}%` }} />
              </div>
              <div className="xp-foot">
                <span>
                  {Math.floor(hud.xp)} / {Math.floor(hud.xpNext)} XP
                </span>
                <span>{maxLevel ? "—" : `${Math.ceil(xpRemaining)} to next`}</span>
              </div>
            </div>
            {!hud.autoAttack && <span className="hold-fire">hold fire · S</span>}
          </div>
          <div className="record">
            <span>
              <b>{hud.kills}</b> / <b>{hud.deaths}</b> / <b>{hud.assists}</b>
            </span>
            <span className="record-label">K / D / A</span>
            <span>
              <b>{hud.cs}</b>
            </span>
            <span className="record-label">minions</span>
          </div>
          </div>
        </div>

        <div className="abilities-wrap">
          <span className="abilities-label">
            Flashes &amp; Rites
            {hud.abilityPoints > 0
              ? ` · ${hud.abilityPoints} point${hud.abilityPoints > 1 ? "s" : ""} to spend`
              : ""}
            <em>Ctrl + key to level</em>
          </span>
          {attackMode && (
            <span className="cast-note attack-note">Attack move · click a direction</span>
          )}
          {hud.channel && (
            <div
              className="rite-cast"
              role="progressbar"
              aria-label={`${hud.channel.name} channelling`}
              aria-valuemin={0}
              aria-valuemax={1}
              aria-valuenow={
                Math.round((1 - hud.channel.remaining / hud.channel.total) * 100) / 100
              }
            >
              <span className="rite-cast-name">{hud.channel.name}</span>
              <span className="rite-cast-time">{hud.channel.remaining.toFixed(1)}s</span>
              <i>
                <b
                  style={{
                    width: `${Math.min(100, (1 - hud.channel.remaining / hud.channel.total) * 100)}%`,
                  }}
                />
              </i>
            </div>
          )}
          <div className="abilities">
          {hud.abilities.map((ability) => {
            const cooling = ability.rank > 0 && ability.readyIn > 0;
            const starved = hud.mana < ability.mana;
            const unlearned = ability.rank === 0;
            const powerDef = def.abilities[ability.slot];
            const shownRank = Math.max(1, ability.rank);
            const tooltipNumbers = abilityNumbers(powerDef, shownRank, hud.abilityPower);
            const nextNumbers = abilityNumbers(
              powerDef,
              Math.min(ability.maxRank, shownRank + 1),
              hud.abilityPower,
            );
            const rankGains = [
              nextNumbers.damage > tooltipNumbers.damage
                ? `+${nextNumbers.damage - tooltipNumbers.damage} damage`
                : "",
              nextNumbers.shield > tooltipNumbers.shield
                ? `+${nextNumbers.shield - tooltipNumbers.shield} shield`
                : "",
              nextNumbers.heal > tooltipNumbers.heal
                ? `+${nextNumbers.heal - tooltipNumbers.heal} heal`
                : "",
              tooltipNumbers.cooldown - nextNumbers.cooldown > 0.05
                ? `${(tooltipNumbers.cooldown - nextNumbers.cooldown).toFixed(1)}s faster recharge`
                : "",
            ].filter(Boolean);
            const rankDelta = rankGains.length ? rankGains.join(", ") : "same power";
            return (
              <div className="ability-slot" key={ability.slot}>
                <button
                  className={`level-up ${ability.canLevel ? "ready" : "idle"}`}
                  onClick={() => onLevel(ability.slot)}
                  disabled={!ability.canLevel}
                  title={
                    unlearned
                      ? `Learn ${ability.name} · ${tooltipNumbers.damage || tooltipNumbers.shield || tooltipNumbers.heal} power, ${tooltipNumbers.cooldown.toFixed(1)}s recharge`
                      : `Rank ${ability.rank} → ${Math.min(ability.maxRank, ability.rank + 1)} · ${rankDelta}`
                  }
                >
                  {ability.canLevel ? "+" : `${ability.rank}/${ability.maxRank}`}
                </button>
                <button
                  className={`ability ${cooling ? "cooling" : ""} ${starved ? "starved" : ""} ${
                    unlearned ? "unlearned" : ""
                  } ${ability.canLevel ? "can-level" : ""} ${
                    targeting === ability.slot ? "targeting" : ""
                  }`}
                  onClick={(event) => onCast(ability.slot, event.altKey)}
                >
                  <span className="ability-key">{keyLabel(settings.binds[ability.slot])}</span>
                  <span className="ability-name">{ability.name}</span>
                  <span
                    className="ability-ranks"
                    aria-label={`Rank ${ability.rank} of ${ability.maxRank}`}
                  >
                    {/* Rites run to seven ranks: a continuous bar reads better
                        than seven tiny pips. */}
                    <i>
                      <b style={{ width: `${(ability.rank / ability.maxRank) * 100}%` }} />
                    </i>
                    <em>
                      {ability.rank}/{ability.maxRank}
                    </em>
                  </span>
                  <span className="ability-cost">{ability.mana}</span>
                  {cooling && <span className="ability-cd">{Math.ceil(ability.readyIn)}</span>}
                  {targeting === ability.slot && <span className="ability-aim">click to aim</span>}
                  {unlearned && (
                    <span className="ability-learn-hint">
                      Ctrl + {keyLabel(settings.binds[ability.slot])}
                    </span>
                  )}
                  <span className="ability-tip">
                    <b>
                      {ability.type} · rank {ability.rank}/{ability.maxRank}
                    </b>
                    <strong>{ability.name}</strong>
                    <span>{ability.description}</span>
                    <dl className="tip-stats">
                      {tooltipNumbers.damage > 0 && (
                        <div>
                          <dt>Damage</dt>
                          <dd>{tooltipNumbers.damage}</dd>
                        </div>
                      )}
                      {tooltipNumbers.shield > 0 && (
                        <div>
                          <dt>Shield</dt>
                          <dd>{tooltipNumbers.shield}</dd>
                        </div>
                      )}
                      {tooltipNumbers.heal > 0 && (
                        <div>
                          <dt>Heal</dt>
                          <dd>{tooltipNumbers.heal}</dd>
                        </div>
                      )}
                      {tooltipNumbers.beamDamage > 0 && (
                        <div>
                          <dt>Damage / s</dt>
                          <dd>{tooltipNumbers.beamDamage}</dd>
                        </div>
                      )}
                      {tooltipNumbers.wardHeal > 0 && (
                        <div>
                          <dt>Heal / s</dt>
                          <dd>{tooltipNumbers.wardHeal}</dd>
                        </div>
                      )}
                      {tooltipNumbers.radius > 0 && (
                        <div>
                          <dt>Radius</dt>
                          <dd>{tooltipNumbers.radius.toFixed(1)}</dd>
                        </div>
                      )}
                      {tooltipNumbers.range > 0 && (
                        <div>
                          <dt>Range</dt>
                          <dd>{Math.round(tooltipNumbers.range)}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Recharge</dt>
                        <dd>{tooltipNumbers.cooldown.toFixed(1)}s</dd>
                      </div>
                      <div>
                        <dt>Mana</dt>
                        <dd>{ability.mana}</dd>
                      </div>
                    </dl>
                    {ability.rank < ability.maxRank && (
                      <small className="tip-next">
                        Rank {Math.min(ability.maxRank, ability.rank + 1)}: {rankDelta}
                      </small>
                    )}
                    <small className="tip-cast">
                      {powerDef.channel
                        ? `Channel ${powerDef.channel.toFixed(1)}s · breaks on damage, root, silence or movement`
                        : "Instant · a Flash never commits you"}
                    </small>
                    {(powerDef.kind === "shield" ||
                      powerDef.kind === "heal" ||
                      powerDef.kind === "haste") && (
                      <small className="tip-selfcast">
                        Alt-click the name, or Alt + {keyLabel(settings.binds[ability.slot])}, to
                        cast it on yourself.
                      </small>
                    )}
                    <small>
                      {unlearned
                        ? `Unlearned — Ctrl + ${keyLabel(settings.binds[ability.slot])} or the + above learns it.`
                        : `Binding ${keyLabel(settings.binds[ability.slot])} · ${
                            settings.quickCast ? "quick cast at the cursor" : "press, then click to aim"
                          }`}
                    </small>
                  </span>
                </button>
              </div>
            );
          })}
          </div>
        </div>

        <div className="minimap">
          <span className="minimap-label">
            {MAP.name} <em>fog of war</em>
          </span>
          <div className="minimap-field">
            {MAP.lanes.map((laneZ) => (
              <div
                key={laneZ}
                className="minimap-lane"
                style={{
                  top: `${mmTop(laneZ - MAP.laneHalf)}%`,
                  height: `${((MAP.laneHalf * 2) / (MAP.maxZ - MAP.minZ)) * 100}%`,
                }}
              />
            ))}
            <canvas ref={fogRef} className="minimap-fog" width={560} height={330} />
            {hud.units
              .filter((unit) => litByAllies(unit, hud.units))
              .map((unit) =>
                unit.kind === "champion" && unit.entity ? (
                  <span
                    key={unit.id}
                    className={`mm-entity ${unit.team} ${unit.id === hud.playerId ? "player" : ""}`}
                    style={{ left: `${mmLeft(unit.x)}%`, top: `${mmTop(unit.z)}%` }}
                  >
                    <EntityArt id={unit.entity} />
                  </span>
                ) : (
                  <span
                    key={unit.id}
                    className={`mm-dot ${unit.team} ${unit.kind} ${unit.id === hud.playerId ? "player" : ""}`}
                    style={{ left: `${mmLeft(unit.x)}%`, top: `${mmTop(unit.z)}%` }}
                  />
                ),
              )}
          </div>
        </div>
      </div>
    </div>
  );
}
