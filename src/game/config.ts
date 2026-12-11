import { v2, type Vec2 } from "./math";

export type MapId = "sundered" | "duskwater" | "glimmergate";

export interface CampDef {
  x: number;
  z: number;
  name: string;
  model: string;
}

export interface MapDef {
  id: MapId;
  name: string;
  subtitle: string;
  blurb: string;
  /** Shown on the lobby picker, e.g. "88 × 64". */
  size: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  laneHalf: number;
  /** z centre of each lane, top to bottom. */
  lanes: number[];
  /** How far the outer roads bow away from the middle of the map. */
  laneBow: number;
  allyNexus: Vec2;
  enemyNexus: Vec2;
  /** mid-lane towers, kept as the canonical anchors */
  allyTower: Vec2;
  enemyTower: Vec2;
  /** Nexal hubs: heal the home team, burn intruders. */
  allyHub: Vec2;
  enemyHub: Vec2;
  spawnOffsets: number[];
  /**
   * Jungle camps sit dead centre between the outer road and mid, walled on
   * three sides. The clearing mouth always faces +z, the camera's side, so the
   * guardian is hidden from the lanes and visible only from the entry.
   */
  camps: CampDef[];
  /** Footprint of the jungle terraces, shared by the renderer. */
  campTerra: { halfX: number; back: number; height: number };
}

/**
 * The Sundered Crossing: three lanes, a Nexus at either end, a Nexal hub
 * behind each Nexus, and jungle camps in the two gaps between the lanes.
 */
const SUNDERED: MapDef = {
  id: "sundered",
  name: "The Sundered Crossing",
  subtitle: "The original three lanes",
  blurb: "Three bowed roads, four jungle terraces, Nexus to Nexus.",
  size: "88 × 64",
  minX: -44,
  maxX: 44,
  minZ: -32,
  maxZ: 32,
  laneHalf: 4.5,
  lanes: [-23, 0, 23],
  laneBow: 4,
  allyNexus: v2(-40, 0),
  enemyNexus: v2(40, 0),
  allyTower: v2(-23, 0),
  enemyTower: v2(23, 0),
  allyHub: v2(-43, 0),
  enemyHub: v2(43, 0),
  spawnOffsets: [-3, -1, 1, 3],
  camps: [
    { x: -21, z: -11.5, name: "Gilded Pegasus", model: "pegasus" },
    { x: -21, z: 11.5, name: "Void Stalker", model: "void-stalker" },
    { x: 21, z: -11.5, name: "Gilded Pegasus", model: "pegasus" },
    { x: 21, z: 11.5, name: "Void Stalker", model: "void-stalker" },
  ],
  campTerra: { halfX: 4.3, back: 5.2, height: 3.2 },
};

/**
 * Duskwater Crossing: the wide map. Everything is 45 % further apart, the
 * roads bow harder, and the jungle holds six terraces instead of four, so a
 * rotation is a real commitment instead of a short cut behind the lanes.
 */
const DUSKWATER: MapDef = {
  id: "duskwater",
  name: "Duskwater Crossing",
  subtitle: "The wide map · six camps",
  blurb: "Wider roads, longer rotations, and two extra jungle terraces to fight over.",
  size: "128 × 92",
  minX: -64,
  maxX: 64,
  minZ: -46,
  maxZ: 46,
  laneHalf: 5,
  lanes: [-34, 0, 34],
  laneBow: 7,
  allyNexus: v2(-60, 0),
  enemyNexus: v2(60, 0),
  allyTower: v2(-34, 0),
  enemyTower: v2(34, 0),
  allyHub: v2(-63, 0),
  enemyHub: v2(63, 0),
  spawnOffsets: [-3, -1, 1, 3],
  camps: [
    { x: -31, z: -17, name: "Gilded Pegasus", model: "pegasus" },
    { x: -31, z: 17, name: "Void Stalker", model: "void-stalker" },
    { x: 0, z: -17, name: "Void Stalker", model: "void-stalker" },
    { x: 0, z: 17, name: "Gilded Pegasus", model: "pegasus" },
    { x: 31, z: -17, name: "Void Stalker", model: "void-stalker" },
    { x: 31, z: 17, name: "Gilded Pegasus", model: "pegasus" },
  ],
  campTerra: { halfX: 4.3, back: 5.2, height: 3.2 },
};

/**
 * The Glimmergate: one wide road, no jungle and no side lanes. It is both the
 * 1v1 duel map and the ARAM map: everybody has to walk into the same fight.
 */
const GLIMMERGATE: MapDef = {
  id: "glimmergate",
  name: "The Glimmergate",
  subtitle: "One lane · duels & ARAM",
  blurb: "A single straight road between two gates. No jungle, no rotations, one fight.",
  size: "96 × 26",
  minX: -48,
  maxX: 48,
  minZ: -13,
  maxZ: 13,
  laneHalf: 7.5,
  lanes: [0],
  laneBow: 0,
  allyNexus: v2(-44, 0),
  enemyNexus: v2(44, 0),
  allyTower: v2(-26, 0),
  enemyTower: v2(26, 0),
  allyHub: v2(-47, 0),
  enemyHub: v2(47, 0),
  spawnOffsets: [-3, -1, 1, 3],
  camps: [],
  campTerra: { halfX: 4.3, back: 5.2, height: 3.2 },
};

export const MAPS: Record<MapId, MapDef> = {
  sundered: SUNDERED,
  duskwater: DUSKWATER,
  glimmergate: GLIMMERGATE,
};

/**
 * The live map. It is mutated in place by `applyMap` so every sim and render
 * module keeps its single import, and a match always reads the map it was
 * started on.
 */
export const MAP: MapDef = { ...SUNDERED };

/** The arena id shown on the live map, for labels that need it. */
export const MAP_ORDER: MapId[] = ["sundered", "duskwater", "glimmergate"];

export function applyMap(id: MapId): MapDef {
  const next = MAPS[id] ?? SUNDERED;
  Object.assign(MAP, next);
  return MAP;
}

export const HUBS = {
  ally: { name: "Starlight Sanctuary Haven", short: "Sanctuary Haven" },
  enemy: { name: "Nexus Outpost Caldera", short: "Outpost Caldera" },
};

/**
 * Centreline of a lane at a given x. The top and bottom roads bow outward so
 * the map reads as three curved ribbons instead of three parallel strips.
 */
export function laneZAt(laneZ: number, x: number): number {
  if (!laneZ) return 0;
  const t = (x - MAP.minX) / (MAP.maxX - MAP.minX);
  const direction = laneZ < 0 ? -1 : 1;
  return laneZ + direction * MAP.laneBow * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
}

export const CONFIG = {
  maxLevel: 25,
  respawnBase: 6,
  respawnPerLevel: 0.75,
  /** V: channel at the current spot, then step out at the Nexal hub. */
  recall: { channel: 6 },
  regen: { hp: 2.5, mana: 6 },
  nexus: { radius: 2.8, hp: 2600 },
  /**
   * A tower drops its wave target and answers any Entity that damages an
   * allied unit inside its footprint; `aggroHold` is how long that memory
   * survives after the last hit.
   */
  tower: { radius: 1.5, hp: 1500, range: 9, damage: 58, interval: 1.15, aggroHold: 6 },
  /**
   * Nexal hub: safe fountain plus anti-dive beam. The beam only covers the
   * fountain core, not the whole base: sieging the Nexus from the lane stays
   * safe, while stepping behind it into the well is still suicide.
   */
  hub: {
    radius: 3.4,
    healRadius: 9,
    healSharePerSecond: 0.1,
    manaSharePerSecond: 0.14,
    beamRange: 5,
    beamDamagePerSecond: 1000,
  },
  /**
   * Neutral jungle camps: pinned to their clearing, weak enough for a level 1
   * Entity to take alone, and worth gold and XP to whoever lands the kill.
   */
  creep: {
    hp: 260,
    damage: 15,
    range: 2.8,
    interval: 1.2,
    radius: 0.75,
    /** Only Entities pull a guardian; waves walk past the walls. */
    aggro: 7.5,
    gold: 45,
    xp: 70,
    respawn: 55,
    regenPerSecond: 0.06,
    /** Seconds after the last hit before an out-of-combat camp regenerates. */
    regenDelay: 4,
  },
  minion: {
    melee: { hp: 240, damage: 14, range: 2.2, interval: 1.15, speed: 3.6, radius: 0.45 },
    ranged: { hp: 165, damage: 18, range: 5.2, interval: 1.35, speed: 3.6, radius: 0.42 },
    aggro: 7.5,
    shareXp: 38,
    lastHitXp: 18,
    shareRange: 16,
  },
  wave: { first: 5, interval: 22, melee: 4, ranged: 1 },
  xp: { championKill: 130, perVictimLevel: 25, assist: 60 },
  gold: {
    start: 700,
    /** Passive income: 60 a minute, 600 every ten minutes. */
    incomePerSecond: 1,
    minion: 24,
    champion: 300,
    perVictimLevel: 25,
    towerTeam: 150,
    towerDestroyer: 100,
    /** Paid to every teammate who helped, even long before the killing blow. */
    assist: 120,
    /** Damage within this window still earns the kill or an assist. */
    assistWindow: 30,
    /** Each repeat kill on the same Entity cuts its bounty by this much. */
    repeatStep: 0.25,
    minMultiplier: 0.25,
  },
};

/** XP needed to leave the given level. */
export function xpToNext(level: number): number {
  return 110 + level * 70;
}
