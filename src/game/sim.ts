import { CONFIG, HUBS, MAP, laneZAt, xpToNext } from "./config";
import {
  ABILITY_SLOTS,
  ENTITIES,
  ENTITY_FX,
  ENTITY_LIST,
  MAX_RANK,
  abilityCooldown,
  canLearnRank,
  rankPower,
  type Ability,
  type AbilityKind,
  type AbilitySlot,
  type EntityId,
} from "./entities";
import {
  add2,
  clamp2,
  dist2,
  dot2,
  len2,
  normalize2,
  scale2,
  segmentDistance,
  sub2,
  v2,
  type Vec2,
} from "./math";
import {
  SHOP_ITEMS,
  SHOP_ITEM_BY_ID,
  SHOP_ITEM_LIMIT,
  itemComponents,
  type ItemEffects,
  type ShopItem,
  type ShopItemId,
} from "./items";

export type Team = "ally" | "enemy" | "neutral";
export type UnitKind = "champion" | "minion" | "tower" | "nexus" | "creep";

interface BaseUnit {
  id: number;
  team: Team;
  kind: UnitKind;
  pos: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

/** A damage-over-time stack, ticked twice a second. */
export interface Dot {
  id: number;
  until: number;
  nextTickAt: number;
  damagePerSecond: number;
  sourceId: number;
}

/**
 * A beam binding the caster to one victim. It drains while the two stay inside
 * `range` and snaps the moment either one leaves, dies or the duration ends.
 */
export interface Tether {
  id: number;
  sourceId: number;
  targetId: number;
  until: number;
  nextTickAt: number;
  damagePerSecond: number;
  range: number;
  slow?: number;
  tint?: number;
}

/** A delayed ground spell, telegraphed from the moment it is cast. */
export interface Detonation {
  id: number;
  sourceId: number;
  team: Team;
  pos: Vec2;
  radius: number;
  /** Sim time the spell lands. */
  at: number;
  damage: number;
  heal: number;
  ability: Ability;
  tint?: number;
}

/** Untouched Entity stats, so selling an item can rebuild the sheet exactly. */
export interface BaseStats {
  maxHp: number;
  maxMana: number;
  attackDamage: number;
  abilityPower: number;
  armor: number;
  speed: number;
  attackInterval: number;
}

export interface Champion extends BaseUnit {
  kind: "champion";
  entity: EntityId;
  /** resonance name shown above the entity */
  name: string;
  /** true for AI-controlled champions; the client Entity is false. */
  bot: boolean;
  /** fixed z lane slot so squads stay spread out */
  laneZ: number;
  /** false after S: hold fire until the next explicit order */
  autoAttack: boolean;
  mana: number;
  maxMana: number;
  level: number;
  xp: number;
  attackDamage: number;
  abilityPower: number;
  armor: number;
  speed: number;
  range: number;
  attackInterval: number;
  attackReadyAt: number;
  cooldowns: Record<AbilitySlot, number>;
  /** spent ranks; 0 means the ability is still unlearned */
  ranks: Record<AbilitySlot, number>;
  /** unspent ability points: one at level 1, one more per level */
  abilityPoints: number;
  shield: number;
  shieldUntil: number;
  hasteUntil: number;
  hastePower: number;
  /** Movement debuff from a control spell; root stops movement entirely. */
  slowUntil: number;
  slowPower: number;
  rootUntil: number;
  /** Cannot cast while silenced, but can still move and attack. */
  silenceUntil: number;
  order: Order | null;
  facing: Vec2;
  respawnAt: number;
  /** Sim time the recall channel finishes; 0 while not recalling. */
  recallAt: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damageDealt: number;
  /** Personal gold, spent in the armory. */
  gold: number;
  /** Every coin this Entity has ever received, spent or not. */
  goldEarned: number;
  items: ShopItemId[];
  /** Additive bonus from Glimmer Magnet Crown. */
  goldBonus: number;
  /** Personal gold per second: the crossing's tithe plus item income. */
  goldPerSec: number;
  /** Extra magic damage on basic attacks from Emberwing Plume. */
  emberBurn: number;
  executeThreshold: number;
  executeBonus: number;
  /** Basic-attack crit chance (0..1) and multiplier; items rebuild both. */
  critChance: number;
  critMultiplier: number;
  /** Rite being channelled, or null. Mana and recharge are spent at the start. */
  channelSlot: AbilitySlot | null;
  channelStart: number;
  channelEnd: number;
  /** Position and aim captured at channel start, so moving breaks it. */
  channelAnchor: Vec2;
  channelAim: Vec2;
  /** Hostile champion damage taken since the channel began. */
  channelDamage: number;
  /** This Entity's current worth; repeat deaths cut it until a kill resets it. */
  bountyMultiplier: number;
  /** Sim time of the last cast; the renderer plays the cast pose. */
  lastCastAt: number;
  /** Slot of that cast, so the renderer can fire a Rite choreography. */
  lastCastSlot: AbilitySlot;
  /**
   * Enemy champions who have damaged this Entity since it last died. The kill
   * and its assist gold are paid from this, not only to the last hit.
   */
  creditedDamage: { championId: number; amount: number; at: number }[];
  /** Burning Road, Radiant Cleave and any other damage-over-time stacks. */
  dots: Dot[];
  /** Sim time each item was bought, for the sell/undo window. */
  itemBoughtAt: Partial<Record<ShopItemId, number>>;
  /** Pre-item stats, used to recompute the sheet when an item is sold. */
  baseStats: BaseStats;
  nextShopAt: number;
}

export type Order =
  | { type: "move"; to: Vec2 }
  | { type: "attack"; targetId: number }
  /** Walk toward a point, but stop to fight anything met on the way. */
  | { type: "attackMove"; to: Vec2 };

export interface Minion extends BaseUnit {
  kind: "minion";
  ranged: boolean;
  damage: number;
  speed: number;
  range: number;
  attackInterval: number;
  attackReadyAt: number;
  /** z centre of the lane this minion marches down */
  laneZ: number;
  targetId: number | null;
  facing: Vec2;
}

export interface Tower extends BaseUnit {
  kind: "tower";
  range: number;
  damage: number;
  attackInterval: number;
  attackReadyAt: number;
  targetId: number | null;
  /** Enemy champion that last hit an allied unit in range, and until when. */
  provokedId: number | null;
  provokedUntil: number;
}

export interface Nexus extends BaseUnit {
  kind: "nexus";
}

/** A neutral jungle camp guardian. */
export interface Creep extends BaseUnit {
  kind: "creep";
  name: string;
  /** Which rigged model the renderer should use. */
  model: string;
  home: Vec2;
  damage: number;
  range: number;
  attackInterval: number;
  attackReadyAt: number;
  targetId: number | null;
  facing: Vec2;
  respawnAt: number;
  /** Sim time the guardian last took damage; regen waits for combat to end. */
  lastHitAt: number;
}

/**
 * A Nexal hub: the Starlight Sanctuary Haven at the allied base and the Nexus
 * Outpost Caldera at the enemy base. Heals the home team, burns intruders.
 */
export interface Hub {
  id: number;
  team: Team;
  name: string;
  pos: Vec2;
  radius: number;
  healRadius: number;
  beamRange: number;
}

/** One frame of anti-dive beam, drawn by the renderer. */
export interface HubBeam {
  hubId: number;
  team: Team;
  from: Vec2;
  to: Vec2;
}

export type Unit = Champion | Minion | Tower | Nexus | Creep;

export type BlastKind = "nova" | "ground" | "line" | "cone" | "heal" | "shield" | "haste" | "slash";

export interface Shot {
  id: number;
  from: Vec2;
  to: Vec2;
  team: Team;
  until: number;
}

/** A travelling basic-attack visual: bolt, minion spark or tower beam. */
export interface Projectile {
  id: number;
  from: Vec2;
  to: Vec2;
  team: Team;
  kind: "bolt" | "spark" | "beam" | "arc";
  bornAt: number;
  until: number;
  /** Caster tint for spell bolts; basic attacks keep the team colour. */
  tint?: number;
}

/**
 * A short-lived visual. `line` and `dash` store the segment midpoint, the
 * heading in `angle`, the travel distance in `length` and the width in
 * `radius`. `cone` stores its origin, range in `radius`, heading in `angle` and
 * the full arc in `length`. Circles use `radius` only.
 */
export interface Blast {
  id: number;
  kind: BlastKind;
  pos: Vec2;
  radius: number;
  angle: number;
  length: number;
  team: Team;
  bornAt: number;
  until: number;
  /** Per-Entity blast colour; omitted keeps the team colour. */
  tint?: number;
}

/**
 * A lingering patch of ground. A "damage" zone burns enemies; a "ward" zone
 * heals and hastens allies, which is the friendly mirror of the same struct.
 */
export interface Zone {
  id: number;
  team: Team;
  pos: Vec2;
  radius: number;
  bornAt: number;
  until: number;
  nextTickAt: number;
  damagePerSecond: number;
  /** Fractional slow applied while standing in the zone. */
  slow?: number;
  sourceId: number;
  tint?: number;
  kind?: "damage" | "ward";
  healPerSecond?: number;
  haste?: number;
}

/** A held line that keeps ticking for its duration. Rites only. */
export interface Beam {
  id: number;
  sourceId: number;
  team: Team;
  /** Heading at cast time; the beam follows the caster as they stand. */
  dir: Vec2;
  range: number;
  width: number;
  bornAt: number;
  until: number;
  nextTickAt: number;
  damagePerSecond: number;
  silence?: number;
  ability: Ability;
  tint?: number;
}

export interface FeedItem {
  id: number;
  text: string;
  tone: "ally" | "enemy" | "system";
  until: number;
}

/**
 * A moment the client can hear or flash without diffing the whole world each
 * frame. Events are pushed by the simulation and drained by the presentation
 * layer, so combat cues stay in step with the damage that caused them.
 */
/** Colour and weight classes the client paints floating combat text with. */
export type CombatTextVariant =
  | "attack"
  | "ability"
  | "true"
  | "heal"
  | "shield"
  | "mana"
  | "crit";

export type SimEvent =
  | { type: "cast"; team: Team; pos: Vec2; kind: AbilityKind; entity: EntityId }
  | {
      type: "riteBroken";
      team: Team;
      pos: Vec2;
      entity: EntityId;
      /** Seconds of recovery the slot was put on. */
      recovery: number;
    }
  | {
      type: "combatText";
      team: Team;
      /** Where the unit stood when the hit landed, for the screen projection. */
      pos: Vec2;
      targetId: number;
      target: UnitKind;
      amount: number;
      variant: CombatTextVariant;
      /** What dealt it, so a champion hit reads heavier than minion chip. */
      source: UnitKind | null;
    }
  | {
      type: "hit";
      team: Team;
      pos: Vec2;
      kind: "attack" | "ability";
      target: UnitKind;
      amount: number;
    }
  | { type: "death"; team: Team; pos: Vec2; kind: "champion" | "minion" | "creep"; entity?: EntityId }
  | { type: "towerDown"; team: Team; pos: Vec2 }
  | { type: "nexusDown"; team: Team; pos: Vec2 }
  | { type: "levelUp"; team: Team; pos: Vec2; level: number };

export interface World {
  time: number;
  nextId: number;
  entities: Champion[];
  minions: Minion[];
  towers: Tower[];
  nexuses: Nexus[];
  creeps: Creep[];
  hubs: Hub[];
  hubBeams: HubBeam[];
  shots: Shot[];
  projectiles: Projectile[];
  blasts: Blast[];
  /** Lingering ground effects (Burning Sky and friends). */
  zones: Zone[];
  /** Beams that keep draining while the pair stays close. */
  tethers: Tether[];
  /** Held lines left by a beam Rite. */
  beams: Beam[];
  /** Ground spells counting down to impact. */
  detonations: Detonation[];
  feed: FeedItem[];
  /** Drained by the client for sound and screen feedback. */
  events: SimEvent[];
  wave: number;
  nextWaveAt: number;
  over: "victory" | "defeat" | null;
}

export const otherTeam = (team: Team): Team => (team === "ally" ? "enemy" : "ally");

/** Crits at base hit for 1.5x; items add to the multiplier. */
export const CRIT_BASE_MULTIPLIER = 1.5;
/** Two crit items may not push the chance past this. */
export const CRIT_CHANCE_CAP = 0.6;

export function allUnits(world: World): Unit[] {
  return [
    ...world.entities,
    ...world.minions,
    ...world.towers,
    ...world.nexuses,
    ...world.creeps,
  ];
}

export function findUnit(world: World, id: number | null | undefined): Unit | null {
  if (id === null || id === undefined) return null;
  return allUnits(world).find((unit) => unit.id === id) ?? null;
}

export function nexusOf(world: World, team: Team): Nexus {
  return world.nexuses.find((nexus) => nexus.team === team)!;
}

export function championOf(world: World, team: Team): Champion {
  return world.entities.find((champ) => champ.team === team)!;
}

export interface WorldOptions {
  /** Entities per team, 1–3. Defaults to a one-lane duel. */
  squadSize?: number;
  /** Resonance names for the allies after the player, slot 1 then slot 2. */
  allyNames?: string[];
  /** Resonance names for the enemy squad, slot 0 first. */
  enemyNames?: string[];
  /** ARAM: shuffle every Entity that is not the player's pick. */
  randomizeEntities?: boolean;
}

export function createWorld(
  playerEntity: EntityId,
  enemyEntity: EntityId,
  playerName = "Resonance",
  options: WorldOptions = {},
): World {
  const squadSize = Math.max(1, Math.min(3, Math.floor(options.squadSize ?? 1)));
  const world: World = {
    time: 0,
    nextId: 1,
    entities: [],
    minions: [],
    towers: [],
    nexuses: [],
    creeps: [],
    hubs: [],
    hubBeams: [],
    shots: [],
    projectiles: [],
    blasts: [],
    zones: [],
    tethers: [],
    beams: [],
    detonations: [],
    feed: [],
    events: [],
    wave: 0,
    nextWaveAt: CONFIG.wave.first,
    over: null,
  };

  createNexus(world, "ally");
  createNexus(world, "enemy");
  createHub(world, "ally");
  createHub(world, "enemy");
  for (const camp of MAP.camps) createCreep(world, camp);
  for (const laneZ of MAP.lanes) {
    createTower(world, "ally", laneZ);
    createTower(world, "enemy", laneZ);
  }

  // Allies fill around the player. Enemies are always bots, including in 3v3.
  // ARAM shuffles the bots' Entities so no two games draft the same lane.
  const shuffle = (ids: EntityId[]): EntityId[] => {
    const next = [...ids];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    return next;
  };
  const others = (banned: EntityId) => ENTITY_LIST.filter((id) => id !== banned);
  const allyPool = [
    playerEntity,
    ...(options.randomizeEntities ? shuffle(others(playerEntity)) : others(playerEntity)),
  ];
  const enemyPool = [
    enemyEntity,
    ...(options.randomizeEntities ? shuffle(others(enemyEntity)) : others(enemyEntity)),
  ];
  const allyNames = options.allyNames ?? [];
  const enemyNames = options.enemyNames ?? [];
  for (let slot = 0; slot < squadSize; slot++) {
    const entity = allyPool[slot] ?? playerEntity;
    const name =
      slot === 0 ? playerName : allyNames[slot - 1] ?? ENTITIES[entity].name;
    world.entities.push(createChampion(world, entity, "ally", name, slot, squadSize, slot !== 0));
  }
  for (let slot = 0; slot < squadSize; slot++) {
    const entity = enemyPool[slot] ?? enemyEntity;
    const name = enemyNames[slot] ?? ENTITIES[entity].name;
    world.entities.push(createChampion(world, entity, "enemy", name, slot, squadSize, true));
  }
  return world;
}

function createNexus(world: World, team: Team): void {
  const anchor = team === "ally" ? MAP.allyNexus : MAP.enemyNexus;
  world.nexuses.push({
    id: world.nextId++,
    team,
    kind: "nexus",
    pos: v2(anchor.x, anchor.z),
    radius: CONFIG.nexus.radius,
    hp: CONFIG.nexus.hp,
    maxHp: CONFIG.nexus.hp,
    alive: true,
  });
}

function createHub(world: World, team: Team): void {
  const anchor = team === "ally" ? MAP.allyHub : MAP.enemyHub;
  world.hubs.push({
    id: world.nextId++,
    team,
    name: team === "ally" ? HUBS.ally.name : HUBS.enemy.name,
    pos: v2(anchor.x, anchor.z),
    radius: CONFIG.hub.radius,
    healRadius: CONFIG.hub.healRadius,
    beamRange: CONFIG.hub.beamRange,
  });
}

function createCreep(world: World, camp: { x: number; z: number; name: string; model: string }): void {
  world.creeps.push({
    id: world.nextId++,
    team: "neutral",
    kind: "creep",
    name: camp.name,
    model: camp.model,
    home: v2(camp.x, camp.z),
    pos: v2(camp.x, camp.z),
    radius: CONFIG.creep.radius,
    hp: CONFIG.creep.hp,
    maxHp: CONFIG.creep.hp,
    alive: true,
    damage: CONFIG.creep.damage,
    range: CONFIG.creep.range,
    attackInterval: CONFIG.creep.interval,
    attackReadyAt: 0,
    targetId: null,
    facing: v2(1, 0),
    respawnAt: 0,
    lastHitAt: -Infinity,
  });
}

function createTower(world: World, team: Team, laneZ: number): void {
  const x = team === "ally" ? MAP.allyTower.x : MAP.enemyTower.x;
  world.towers.push({
    id: world.nextId++,
    team,
    kind: "tower",
    pos: v2(x, laneZ),
    radius: CONFIG.tower.radius,
    hp: CONFIG.tower.hp,
    maxHp: CONFIG.tower.hp,
    alive: true,
    range: CONFIG.tower.range,
    damage: CONFIG.tower.damage,
    attackInterval: CONFIG.tower.interval,
    attackReadyAt: 0,
    targetId: null,
    provokedId: null,
    provokedUntil: 0,
  });
}

function createChampion(
  world: World,
  entity: EntityId,
  team: Team,
  name: string,
  slot = 0,
  squadSize = 1,
  bot = true,
): Champion {
  const def = ENTITIES[entity];
  const anchor = team === "ally" ? MAP.allyNexus : MAP.enemyNexus;
  // Slot 0 holds mid; a second Entity takes top; a third takes bot. The player
  // is always slot 0, so a 3v3 covers every lane. A one-lane arena piles all
  // three onto the same road instead of reading past the end of the array.
  const topLane = MAP.lanes[0] ?? 0;
  const botLane = MAP.lanes[MAP.lanes.length - 1] ?? 0;
  const laneZ = slot === 0 || squadSize <= 1 ? 0 : slot === 1 ? topLane : botLane;
  return {
    id: world.nextId++,
    team,
    kind: "champion",
    entity,
    name,
    bot,
    laneZ,
    autoAttack: true,
    pos: v2(
      anchor.x + (team === "ally" ? 5 : -5) + (team === "ally" ? -1 : 1) * slot * 1.2,
      laneZ,
    ),
    radius: def.radius,
    hp: def.maxHp,
    maxHp: def.maxHp,
    alive: true,
    mana: def.maxMana,
    maxMana: def.maxMana,
    level: 1,
    xp: 0,
    attackDamage: def.attackDamage,
    abilityPower: def.abilityPower,
    armor: def.armor,
    speed: def.speed,
    range: def.range,
    attackInterval: def.attackInterval,
    attackReadyAt: 0,
    cooldowns: { q: 0, w: 0, e: 0, r: 0 },
    ranks: { q: 0, w: 0, e: 0, r: 0 },
    abilityPoints: 1,
    shield: 0,
    shieldUntil: 0,
    hasteUntil: 0,
    hastePower: 0,
    slowUntil: 0,
    slowPower: 0,
    rootUntil: 0,
    silenceUntil: 0,
    order: null,
    facing: v2(team === "ally" ? 1 : -1, 0),
    respawnAt: 0,
    recallAt: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    cs: 0,
    damageDealt: 0,
    gold: CONFIG.gold.start,
    goldEarned: CONFIG.gold.start,
    items: [],
    goldBonus: 0,
    goldPerSec: CONFIG.gold.incomePerSecond,
    emberBurn: 0,
    executeThreshold: 0,
    executeBonus: 0,
    critChance: 0,
    critMultiplier: CRIT_BASE_MULTIPLIER,
    channelSlot: null,
    channelStart: 0,
    channelEnd: 0,
    channelAnchor: v2(0, 0),
    channelAim: v2(0, 0),
    channelDamage: 0,
    bountyMultiplier: 1,
    lastCastAt: 0,
    lastCastSlot: "q",
    creditedDamage: [],
    dots: [],
    itemBoughtAt: {},
    baseStats: {
      maxHp: def.maxHp,
      maxMana: def.maxMana,
      attackDamage: def.attackDamage,
      abilityPower: def.abilityPower,
      armor: def.armor,
      speed: def.speed,
      attackInterval: def.attackInterval,
    },
    /** Bots shop when the first wave arrives, not before the gates open. */
    nextShopAt: CONFIG.wave.first,
  };
}

function spawnWave(world: World): Minion[] {
  const spawned: Minion[] = [];
  for (const team of ["ally", "enemy"] as Team[]) {
    const anchor = team === "ally" ? MAP.allyNexus : MAP.enemyNexus;
    const sign = team === "ally" ? 1 : -1;
    for (const laneZ of MAP.lanes) {
      const groups = [
        { stats: CONFIG.minion.melee, ranged: false, count: CONFIG.wave.melee },
        { stats: CONFIG.minion.ranged, ranged: true, count: CONFIG.wave.ranged },
      ];
      for (const group of groups) {
        for (let index = 0; index < group.count; index++) {
          const spread = group.ranged
            ? 0
            : (index - (group.count - 1) / 2) * 1.15;
          const spawnX = anchor.x + sign * 4;
          const minion: Minion = {
            id: world.nextId++,
            team,
            kind: "minion",
            pos: v2(spawnX, laneZAt(laneZ, spawnX) + spread),
            radius: group.stats.radius,
            hp: group.stats.hp,
            maxHp: group.stats.hp,
            alive: true,
            ranged: group.ranged,
            damage: group.stats.damage,
            speed: group.stats.speed,
            range: group.stats.range,
            attackInterval: group.stats.interval,
            attackReadyAt: 0,
            laneZ,
            targetId: null,
            facing: v2(sign, 0),
          };
          world.minions.push(minion);
          spawned.push(minion);
        }
      }
    }
  }
  return spawned;
}

export function stepWorld(world: World, dt: number): void {
  if (world.over) return;
  // Worlds restored from an older save may predate these effect lists.
  world.tethers ??= [];
  world.beams ??= [];
  world.detonations ??= [];
  const step = Math.min(0.05, Math.max(0, dt));
  world.time += step;

  while (world.time >= world.nextWaveAt) {
    world.wave += 1;
    spawnWave(world);
    world.nextWaveAt += CONFIG.wave.interval;
  }

  stepHubs(world, step);
  stepBotAI(world);
  for (const champ of world.entities) stepChampion(world, champ, step);
  stepZones(world);
  stepDetonations(world);
  stepTethers(world);
  stepBeams(world);
  for (const minion of world.minions) stepMinion(world, minion, step);
  for (const creep of world.creeps) stepCreep(world, creep, step);
  for (const tower of world.towers) stepTower(world, tower);

  world.minions = world.minions.filter((minion) => minion.alive);
  world.shots = world.shots.filter((shot) => shot.until > world.time);
  world.projectiles = world.projectiles.filter((projectile) => projectile.until > world.time);
  world.blasts = world.blasts.filter((blast) => blast.until > world.time);
  world.zones = world.zones.filter((zone) => zone.until > world.time);
  world.tethers = world.tethers.filter((tether) => tether.until > world.time);
  world.beams = world.beams.filter((beam) => beam.until > world.time);
  world.detonations = world.detonations.filter((entry) => entry.at > world.time);
  world.feed = world.feed.filter((item) => item.until > world.time);
  // A stalled or backgrounded client must not let the cue queue grow forever.
  if (world.events.length > 96) world.events.splice(0, world.events.length - 96);

  if (!world.over) checkEnd(world);
}

function checkEnd(world: World): void {
  if (!nexusOf(world, "enemy").alive) world.over = "victory";
  else if (!nexusOf(world, "ally").alive) world.over = "defeat";
}

function moveToward(from: Vec2, to: Vec2, step: number, stopAt = 0): Vec2 {
  const delta = sub2(to, from);
  const distance = len2(delta);
  if (distance <= stopAt + 0.05) return from;
  const travel = Math.min(step, distance - stopAt);
  return clamp2(add2(from, scale2(normalize2(delta), travel)), MAP.minX, MAP.maxX, MAP.minZ, MAP.maxZ);
}

function headingVector(from: Vec2, to: Vec2, fallback: Vec2): Vec2 {
  const delta = sub2(to, from);
  return len2(delta) > 0.05 ? normalize2(delta) : fallback;
}

function moveSpeed(world: World, champ: Champion): number {
  const haste = world.time < champ.hasteUntil ? 1 + champ.hastePower : 1;
  const slow = world.time < champ.slowUntil ? 1 - champ.slowPower : 1;
  const rooted = world.time < champ.rootUntil ? 0 : 1;
  return champ.speed * haste * slow * rooted;
}

function stepChampion(world: World, champ: Champion, dt: number): void {
  // The crossing pays every Entity, dead or alive, one gold per second. Items
  // that raise the meter are folded into goldPerSec when the sheet is rebuilt.
  if (typeof champ.goldPerSec !== "number") champ.goldPerSec = CONFIG.gold.incomePerSecond;
  const income = champ.goldPerSec * dt;
  if (income > 0) {
    champ.gold += income;
    champ.goldEarned += income;
  }

  if (!champ.alive) {
    if (world.time >= champ.respawnAt) respawnChampion(world, champ);
    return;
  }

  champ.hp = Math.min(champ.maxHp, champ.hp + CONFIG.regen.hp * dt);
  champ.mana = Math.min(champ.maxMana, champ.mana + CONFIG.regen.mana * dt);
  if (champ.shieldUntil <= world.time) champ.shield = 0;

  // Damage-over-time ticks before anything else, so a burn can end the fight
  // before a recall or an order gets to move the victim.
  champ.dots ??= [];
  if (champ.dots.length > 0) {
    champ.dots = champ.dots.filter((dot) => dot.until > world.time);
    for (const dot of champ.dots) {
      if (world.time < dot.nextTickAt) continue;
      dot.nextTickAt = world.time + 0.5;
      const source = world.entities.find((entry) => entry.id === dot.sourceId) ?? null;
      dealDamage(world, source, champ, dot.damagePerSecond * 0.5, "ability");
      if (!champ.alive) return;
    }
  }

  // A Rite holds the caster in place until its channel elapses. Enemy damage
  // above the break threshold (applied in dealDamage), a root, a silence or a
  // move order all break it; a completed channel resolves like a normal cast.
  if (champ.channelSlot) {
    if (world.time < champ.rootUntil) {
      breakChannel(world, champ, "root");
      return;
    }
    if (world.time < champ.silenceUntil) {
      breakChannel(world, champ, "silence");
      return;
    }
    if (dist2(champ.pos, champ.channelAnchor) > 0.4) {
      breakChannel(world, champ, "move");
      return;
    }
    if (world.time < champ.channelEnd) return;
    completeChannel(world, champ);
    return;
  }

  // A recall holds still for its channel; any damage or order cancels it.
  if (champ.recallAt > 0) {
    if (world.time < champ.recallAt) return;
    const hub = world.hubs.find((entry) => entry.team === champ.team);
    const base = hub?.pos ?? (champ.team === "ally" ? MAP.allyNexus : MAP.enemyNexus);
    champ.pos = v2(base.x + (champ.team === "ally" ? 2 : -2), champ.laneZ);
    champ.recallAt = 0;
    champ.order = null;
    champ.attackReadyAt = world.time;
    pushFeed(
      world,
      `${ENTITIES[champ.entity].name} recalls to base`,
      champ.team === "ally" ? "ally" : "enemy",
    );
    return;
  }

  const order = champ.order;
  if (order?.type === "move") {
    if (dist2(champ.pos, order.to) <= 0.4) {
      champ.order = null;
      return;
    }
    champ.facing = headingVector(champ.pos, order.to, champ.facing);
    champ.pos = moveToward(champ.pos, order.to, moveSpeed(world, champ) * dt);
    return;
  }

  if (order?.type === "attack") {
    const target = findUnit(world, order.targetId);
    if (!target || !target.alive) {
      champ.order = null;
      return;
    }
    const reach = champ.range + target.radius;
    if (dist2(champ.pos, target.pos) > reach) {
      champ.facing = headingVector(champ.pos, target.pos, champ.facing);
      champ.pos = moveToward(
        champ.pos,
        target.pos,
        moveSpeed(world, champ) * dt,
        reach * 0.92,
      );
      return;
    }
    attack(world, champ, target);
    return;
  }

  if (order?.type === "attackMove") {
    // Attack-move: never walk past a target. Stop at attack range and fight.
    const target = nearestUnit(world, champ.pos, otherTeam(champ.team), Math.max(8, champ.range + 2), [
      "champion",
      "minion",
    ]);
    if (target) {
      const reach = champ.range + target.radius;
      if (dist2(champ.pos, target.pos) > reach) {
        champ.facing = headingVector(champ.pos, target.pos, champ.facing);
        champ.pos = moveToward(
          champ.pos,
          target.pos,
          moveSpeed(world, champ) * dt,
          reach * 0.92,
        );
        return;
      }
      attack(world, champ, target);
      return;
    }
    if (dist2(champ.pos, order.to) <= 0.4) {
      champ.order = null;
      return;
    }
    champ.facing = headingVector(champ.pos, order.to, champ.facing);
    champ.pos = moveToward(
      champ.pos,
      order.to,
      moveSpeed(world, champ) * dt,
    );
    return;
  }

  // Idle entities answer anything that walks into attack range, until S is
  // pressed (an explicit order turns the instinct back on).
  if (!champ.autoAttack) return;
  const nearby = nearestUnit(world, champ.pos, otherTeam(champ.team), champ.range + 1.5, [
    "champion",
    "minion",
  ]);
  if (nearby) attack(world, champ, nearby);
}

/** Lingering ground effects tick twice a second on every enemy standing inside. */
function stepZones(world: World): void {
  for (const zone of world.zones) {
    if (world.time < zone.nextTickAt) continue;
    zone.nextTickAt = world.time + 0.5;
    const source = world.entities.find((champ) => champ.id === zone.sourceId) ?? null;
    for (const unit of allUnits(world)) {
      if (!unit.alive) continue;
      if (dist2(unit.pos, zone.pos) > zone.radius + unit.radius) continue;
      // A ward is the friendly mirror of a burning patch: it only touches
      // champions on the caster's own team.
      if (zone.kind === "ward") {
        if (unit.team !== zone.team || unit.kind !== "champion") continue;
        restorePools(world, unit, (zone.healPerSecond ?? 0) * 0.5, 0);
        if (zone.haste) {
          unit.hasteUntil = Math.max(unit.hasteUntil, world.time + 0.6);
          unit.hastePower = Math.max(unit.hastePower, zone.haste);
        }
        continue;
      }
      if (unit.team === zone.team) continue;
      if (unit.kind !== "champion" && unit.kind !== "minion" && unit.kind !== "creep") continue;
      dealDamage(world, source, unit, zone.damagePerSecond * 0.5, "ability");
      if (zone.slow && unit.kind === "champion") {
        unit.slowUntil = Math.max(unit.slowUntil, world.time + 0.6);
        unit.slowPower = Math.max(unit.slowPower, zone.slow);
      }
    }
  }
}

function attack(world: World, champ: Champion, target: Unit): void {
  if (world.time < champ.attackReadyAt) return;
  champ.attackReadyAt = world.time + champ.attackInterval;
  champ.facing = headingVector(champ.pos, target.pos, champ.facing);
  if (champ.range > 3.2) {
    pushProjectile(world, champ.pos, target.pos, champ.team, "bolt");
  } else {
    // Every basic attack travels; melee throws a short-lived arc at the target.
    pushProjectile(world, champ.pos, target.pos, champ.team, "arc");
    pushBlast(
      world,
      "slash",
      target.pos,
      0.8,
      Math.atan2(champ.facing.x, champ.facing.z),
      1.2,
      champ.team,
      world.time,
      0.2,
    );
  }
  // One roll per basic attack, never per damage-over-time tick or ability.
  const crit = champ.critChance > 0 && Math.random() < champ.critChance;
  dealDamage(
    world,
    champ,
    target,
    crit ? champ.attackDamage * champ.critMultiplier : champ.attackDamage,
    "attack",
    false,
    crit,
  );
  if (champ.emberBurn > 0 && target.alive) {
    dealDamage(world, champ, target, champ.emberBurn, "ability");
  }
}

function stepMinion(world: World, minion: Minion, dt: number): void {
  if (!minion.alive) return;

  let target = findUnit(world, minion.targetId);
  if (!target || !target.alive || dist2(minion.pos, target.pos) > CONFIG.minion.aggro) {
    target = nearestUnit(world, minion.pos, otherTeam(minion.team), CONFIG.minion.aggro, [
      "champion",
      "minion",
      "tower",
      "nexus",
    ]);
    minion.targetId = target?.id ?? null;
  }

  if (!target) {
    const goal = minion.team === "ally" ? MAP.enemyNexus : MAP.allyNexus;
    const forward = minion.team === "ally" ? 1 : -1;
    // March the lane, then converge on the Nexus once the base gate is close.
    const lanePoint =
      Math.abs(goal.x - minion.pos.x) > 8
        ? v2(goal.x - forward * 8, laneZAt(minion.laneZ, minion.pos.x))
        : goal;
    minion.facing = headingVector(minion.pos, lanePoint, minion.facing);
    minion.pos = moveToward(minion.pos, lanePoint, minion.speed * dt);
    return;
  }

  const reach = minion.range + target.radius;
  if (dist2(minion.pos, target.pos) > reach) {
    minion.facing = headingVector(minion.pos, target.pos, minion.facing);
    minion.pos = moveToward(minion.pos, target.pos, minion.speed * dt, reach * 0.9);
    return;
  }

  if (world.time >= minion.attackReadyAt) {
    minion.attackReadyAt = world.time + minion.attackInterval;
    dealDamage(world, minion, target, minion.damage, "attack");
    if (minion.ranged) pushProjectile(world, minion.pos, target.pos, minion.team, "spark");
  }
}

/** Nexal hubs heal their team and melt any enemy Entity that dives in. */
function stepHubs(world: World, dt: number): void {
  world.hubBeams = [];
  for (const hub of world.hubs) {
    for (const unit of allUnits(world)) {
      if (!unit.alive || unit.team === "neutral") continue;
      // Hubs answer Entities, not waves: minions must still be able to siege.
      if (unit.kind !== "champion") continue;
      const distance = dist2(unit.pos, hub.pos);
      if (unit.team === hub.team) {
        if (distance > hub.healRadius) continue;
        unit.hp = Math.min(
          unit.maxHp,
          unit.hp + unit.maxHp * CONFIG.hub.healSharePerSecond * dt,
        );
        unit.mana = Math.min(
          unit.maxMana,
          unit.mana + unit.maxMana * CONFIG.hub.manaSharePerSecond * dt,
        );
      } else if (distance <= hub.beamRange) {
        dealDamage(world, null, unit, CONFIG.hub.beamDamagePerSecond * dt, "ability");
        world.hubBeams.push({ hubId: hub.id, team: hub.team, from: { ...hub.pos }, to: { ...unit.pos } });
      }
    }
  }
}

function nearestHostile(world: World, creep: Creep, range: number): Unit | null {
  let best: Unit | null = null;
  let bestDistance = range;
  for (const unit of allUnits(world)) {
    if (!unit.alive || unit.team === "neutral") continue;
    // Waves walk past the jungle walls, so only Entities pull a guardian.
    if (unit.kind !== "champion") continue;
    const distance = dist2(creep.pos, unit.pos);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = unit;
    }
  }
  return best;
}

function stepCreep(world: World, creep: Creep, dt: number): void {
  if (!creep.alive) {
    if (world.time >= creep.respawnAt) {
      creep.alive = true;
      creep.hp = creep.maxHp;
      creep.pos = { ...creep.home };
      creep.targetId = null;
      creep.lastHitAt = -Infinity;
    }
    return;
  }

  // A guardian never leaves its clearing: it is pinned to the camp marker, so
  // no kiting, no leashing and no wandering off into a lane.
  creep.pos = { ...creep.home };

  // Regeneration only starts once the fight is over: a guardian that is being
  // attacked, or was hit in the last few seconds, holds its wounds.
  const outOfCombat = world.time - creep.lastHitAt >= CONFIG.creep.regenDelay;
  if (creep.hp < creep.maxHp && outOfCombat && creep.targetId === null) {
    creep.hp = Math.min(creep.maxHp, creep.hp + creep.maxHp * CONFIG.creep.regenPerSecond * dt);
  }

  let target = findUnit(world, creep.targetId);
  if (
    !target ||
    !target.alive ||
    target.team === "neutral" ||
    dist2(creep.pos, target.pos) > CONFIG.creep.aggro
  ) {
    target = nearestHostile(world, creep, CONFIG.creep.aggro);
    creep.targetId = target?.id ?? null;
  }
  if (!target) return;

  creep.facing = headingVector(creep.pos, target.pos, creep.facing);
  if (dist2(creep.pos, target.pos) > creep.range + target.radius) return;

  if (world.time >= creep.attackReadyAt) {
    creep.attackReadyAt = world.time + creep.attackInterval;
    dealDamage(world, creep, target, creep.damage, "attack");
  }
}

function stepTower(world: World, tower: Tower): void {
  if (!tower.alive) return;

  // An Entity that hit an allied unit in reach outranks the wave, the same way
  // a dive is punished in a full MOBA.
  const provoker = findUnit(world, tower.provokedId);
  const provoked =
    provoker &&
    provoker.alive &&
    world.time <= tower.provokedUntil &&
    dist2(tower.pos, provoker.pos) <= tower.range
      ? provoker
      : null;
  if (!provoked) {
    tower.provokedId = null;
    tower.provokedUntil = 0;
  }

  let target = provoked ?? findUnit(world, tower.targetId);
  if (!target || !target.alive || dist2(tower.pos, target.pos) > tower.range) {
    target = nearestUnit(world, tower.pos, otherTeam(tower.team), tower.range, ["minion"]);
    if (!target) {
      target = nearestUnit(world, tower.pos, otherTeam(tower.team), tower.range, ["champion"]);
    }
  }
  tower.targetId = target?.id ?? null;
  if (!target) return;

  if (world.time >= tower.attackReadyAt) {
    tower.attackReadyAt = world.time + tower.attackInterval;
    dealDamage(world, tower, target, tower.damage, "attack");
    pushProjectile(world, tower.pos, target.pos, tower.team, "beam");
  }
}

function stepBotAI(world: World): void {
  for (const bot of world.entities) {
    if (bot.bot && bot.alive) stepOneBot(world, bot);
  }
}

function closestOf(bot: Champion, units: Unit[], kinds: UnitKind[]): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Infinity;
  for (const unit of units) {
    if (!unit.alive || !kinds.includes(unit.kind)) continue;
    const distance = dist2(bot.pos, unit.pos);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = unit;
    }
  }
  return best;
}

const BOT_SHOP_ORDER: Record<EntityId, ShopItemId[]> = {
  vanguard: [
    "bastion_greaves",
    "radiant_shield",
    "mirrorgate",
    "graveglass_shard",
    "sunspire_signet",
    "emberwing_plume",
    "glimmer_magnet_crown",
  ],
  courier: [
    "sunspire_signet",
    "emberwing_plume",
    "mirrorgate",
    "glimmer_magnet_crown",
    "radiant_shield",
    "graveglass_shard",
    "bastion_greaves",
  ],
  seraph: [
    "sunspire_signet",
    "radiant_shield",
    "glimmer_magnet_crown",
    "emberwing_plume",
    "bastion_greaves",
    "mirrorgate",
    "graveglass_shard",
  ],
  nightfall: [
    "graveglass_shard",
    "mirrorgate",
    "glimmer_magnet_crown",
    "emberwing_plume",
    "bastion_greaves",
    "radiant_shield",
    "sunspire_signet",
  ],
  "solari-legionnaire": [
    "bastion_greaves",
    "radiant_shield",
    "mirrorgate",
    "glimmer_magnet_crown",
    "graveglass_shard",
    "sunspire_signet",
  ],
  "umbri-thrall": [
    "sunspire_signet",
    "emberwing_plume",
    "graveglass_shard",
    "radiant_shield",
    "bastion_greaves",
    "glimmer_magnet_crown",
  ],
  "gilded-pegasus": [
    "sunspire_signet",
    "radiant_shield",
    "glimmer_magnet_crown",
    "emberwing_plume",
    "bastion_greaves",
    "graveglass_shard",
  ],
  "void-stalker": [
    "duskveil_dagger",
    "whisperfang",
    "mirrorgate",
    "prismatic_rend",
    "graveglass_shard",
    "radiant_shield",
  ],
};

/** Bots spend their lane gold so the enemy build scales with the match. */
function autoBuyBot(world: World, bot: Champion): void {
  if (world.time < bot.nextShopAt) return;
  const order = BOT_SHOP_ORDER[bot.entity] ?? SHOP_ITEMS.map((item) => item.id);
  // Ascensions are the best gold a bot can spend, so they come first once
  // every ingredient is owned. A recipe consumes those slots, so it never
  // needs a free one.
  const upgrade = SHOP_ITEMS.find((item) => {
    const ingredients = itemComponents(item);
    return (
      ingredients.length > 0 &&
      ingredients.every((id) => bot.items.includes(id)) &&
      !bot.items.includes(item.id) &&
      item.cost <= bot.gold
    );
  });
  if (upgrade) {
    if (buyItem(world, bot.id, upgrade.id).ok) bot.nextShopAt = world.time + 7;
    return;
  }
  if (bot.items.length >= SHOP_ITEM_LIMIT) return;
  const next = order.find(
    (id) => !bot.items.includes(id) && SHOP_ITEM_BY_ID[id].cost <= bot.gold,
  );
  if (!next) return;
  if (buyItem(world, bot.id, next).ok) bot.nextShopAt = world.time + 7;
}

/** Bots buy ranks as soon as they level, preferring the basic kit. */
function autoLevelBot(world: World, bot: Champion): void {
  if (bot.abilityPoints <= 0) return;
  for (const slot of ["q", "e", "w", "r"] as AbilitySlot[]) {
    if (levelAbility(world, bot.id, slot)) return;
  }
}

function stepOneBot(world: World, bot: Champion): void {
  const ownNexus = nexusOf(world, bot.team);
  const forward = bot.team === "ally" ? 1 : -1;
  autoLevelBot(world, bot);
  autoBuyBot(world, bot);
  // A channelling bot stands still: giving it a new order here would break
  // its own Rite on the next press.
  if (bot.channelSlot) return;

  if (bot.hp <= bot.maxHp * 0.28) {
    bot.order = { type: "move", to: v2(ownNexus.pos.x - forward * 6, bot.laneZ) };
    return;
  }

  // A bot only fights what it can see from its own lane; the rest is lane
  // pressure, so a top-lane bot does not sprint across the jungle to bot.
  const inLane = allUnits(world).filter(
    (unit) => unit.alive && unit.team !== bot.team && Math.abs(unit.pos.z - bot.laneZ) <= 9,
  );
  let target: Unit | null = closestOf(
    bot,
    inLane.filter((unit) => dist2(bot.pos, unit.pos) <= bot.range + 6),
    ["champion"],
  );
  if (!target) {
    target = closestOf(
      bot,
      inLane.filter((unit) => dist2(bot.pos, unit.pos) <= 16),
      ["minion"],
    );
  }
  if (!target) {
    target = closestOf(
      bot,
      inLane.filter((unit) => dist2(bot.pos, unit.pos) <= 30),
      ["tower", "nexus"],
    );
  }

  if (!target) {
    // Lane with the wave instead of sprinting past it: follow the front-most
    // allied minion in this lane, and hold near the own tower between waves.
    const ownMinions = world.minions.filter(
      (minion) => minion.alive && minion.team === bot.team && minion.laneZ === bot.laneZ,
    );
    const enemyTower = world.towers.find(
      (tower) => tower.team !== bot.team && tower.alive && Math.abs(tower.pos.z - bot.laneZ) < 6,
    );
    if (ownMinions.length > 0) {
      const front = ownMinions.reduce((best, minion) =>
        minion.pos.x * forward > best.pos.x * forward ? minion : best,
      );
      bot.order = { type: "move", to: v2(front.pos.x - forward * 2, bot.laneZ) };
    } else if (enemyTower) {
      const ownTower = world.towers.find(
        (tower) => tower.team === bot.team && tower.alive && Math.abs(tower.pos.z - bot.laneZ) < 6,
      );
      bot.order = {
        type: "move",
        to: v2((ownTower?.pos.x ?? ownNexus.pos.x) - forward * 5, bot.laneZ),
      };
    } else {
      // Lane is open: converge with the wave on the enemy Nexus.
      const goal = nexusOf(world, otherTeam(bot.team));
      bot.order = {
        type: "move",
        to: dist2(bot.pos, goal.pos) < 14 ? goal.pos : v2(goal.pos.x - forward * 9, bot.laneZ),
      };
    }
    return;
  }

  const reach = bot.range + target.radius;
  if (dist2(bot.pos, target.pos) <= reach) {
    bot.order = { type: "attack", targetId: target.id };
  } else {
    bot.order = { type: "move", to: target.pos };
  }

  const def = ENTITIES[bot.entity];
  for (const slot of ABILITY_SLOTS) {
    const ability = def.abilities[slot];
    if (bot.ranks[slot] <= 0) continue;
    if (world.time < bot.cooldowns[slot] || bot.mana < ability.mana) continue;
    if (ability.kind === "shield" && bot.hp > bot.maxHp * 0.65) continue;
    if (ability.kind === "heal" && bot.hp > bot.maxHp * 0.55) continue;
    // Do not start a commitment while losing or rooted.
    if (slot === "r" && (bot.hp < bot.maxHp * 0.35 || world.time < bot.rootUntil)) continue;
    const castRange = ability.range ?? ability.radius ?? ability.dash ?? 5;
    if (dist2(bot.pos, target.pos) > castRange + target.radius + 2) continue;
    // Deterministic hesitation: the bot still holds casts sometimes, but two
    // identical matches can no longer diverge just because of a coin flip.
    const cadence = Math.floor(world.time * 10) + slot.charCodeAt(0) + bot.id;
    if (cadence % 5 < 2) continue;
    castAbility(world, bot.id, slot, target.pos);
    break;
  }
}

export function orderMove(world: World, championId: number, to: Vec2): void {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ || !champ.alive) return;
  // Walking away is a decision to give up the Rite.
  if (champ.channelSlot) breakChannel(world, champ, "move");
  champ.recallAt = 0;
  champ.autoAttack = true;
  champ.order = {
    type: "move",
    to: clamp2(to, MAP.minX, MAP.maxX, MAP.minZ, MAP.maxZ),
  };
}

export function orderAttackMove(world: World, championId: number, to: Vec2): void {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ || !champ.alive) return;
  if (champ.channelSlot) breakChannel(world, champ, "move");
  champ.recallAt = 0;
  champ.autoAttack = true;
  champ.order = {
    type: "attackMove",
    to: clamp2(to, MAP.minX, MAP.maxX, MAP.minZ, MAP.maxZ),
  };
}

export function orderAttack(world: World, championId: number, targetId: number): void {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ || !champ.alive) return;
  const target = findUnit(world, targetId);
  if (!target || !target.alive || target.team === champ.team) return;
  if (champ.channelSlot) breakChannel(world, champ, "move");
  champ.recallAt = 0;
  champ.autoAttack = true;
  champ.order = { type: "attack", targetId };
}

/** S: drop the current order and hold fire until the next order. */
export function clearOrder(champion: Champion): void {
  champion.order = null;
  champion.autoAttack = false;
  champion.recallAt = 0;
}

/** V: channel for a few seconds, then step out at the Nexal hub. */
export function beginRecall(world: World, championId: number): boolean {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ || !champ.alive || champ.recallAt > 0) return false;
  champ.order = null;
  champ.recallAt = world.time + CONFIG.recall.channel;
  return true;
}

export function cancelRecall(champ: Champion): void {
  champ.recallAt = 0;
}

/** Spends an ability point on a Flash or Rite. Returns false when it cannot. */
export function levelAbility(world: World, championId: number, slot: AbilitySlot): boolean {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ) return false;
  if (champ.abilityPoints <= 0) return false;
  const rank = champ.ranks[slot];
  if (!canLearnRank(slot, rank, champ.level)) return false;
  champ.ranks[slot] = rank + 1;
  champ.abilityPoints -= 1;
  return true;
}

export type BuyResult =
  | { ok: true; item: ShopItem }
  | { ok: false; error: string };

/** Buys one armory item; the item is permanent for the match. */
export function buyItem(
  world: World,
  championId: number,
  itemId: ShopItemId,
): BuyResult {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ) return { ok: false, error: "No Entity is selected." };
  if (world.over) return { ok: false, error: "The match is already over." };

  const item = SHOP_ITEM_BY_ID[itemId];
  if (!item) return { ok: false, error: "That item is not in the armory." };
  // Draughts are drunk on purchase: gold in, pools back, no slot taken.
  if (item.consumable) {
    if (champ.gold < item.cost) {
      return { ok: false, error: `Need ${item.cost - champ.gold} more gold.` };
    }
    const hp = item.consumable.hp ?? 0;
    const mana = item.consumable.mana ?? 0;
    if (hp > 0 && champ.hp >= champ.maxHp) {
      return { ok: false, error: "You are already at full health." };
    }
    if (mana > 0 && champ.mana >= champ.maxMana) {
      return { ok: false, error: "Your mana is already full." };
    }
    champ.gold -= item.cost;
    restorePools(world, champ, hp, mana);
    return { ok: true, item };
  }
  if (champ.items.includes(itemId)) {
    return { ok: false, error: "You already own that item." };
  }
  // A recipe consumes every ingredient it lists; a foundation has none.
  const components = itemComponents(item);
  const missing = components.filter((id) => !champ.items.includes(id));
  if (missing.length > 0) {
    const names = missing.map((id) => SHOP_ITEM_BY_ID[id].name).join(" + ");
    return { ok: false, error: `Requires ${names} in your slots.` };
  }
  // An ascension takes its ingredients' slots, so only a fresh item needs room.
  if (components.length === 0 && champ.items.length >= SHOP_ITEM_LIMIT) {
    return { ok: false, error: "Your six item slots are full." };
  }
  if (champ.gold < item.cost) {
    return { ok: false, error: `Need ${item.cost - champ.gold} more gold.` };
  }

  champ.gold -= item.cost;
  for (const id of components) {
    const index = champ.items.indexOf(id);
    if (index >= 0) champ.items.splice(index, 1);
    delete champ.itemBoughtAt[id];
  }
  champ.items.push(itemId);
  champ.itemBoughtAt[itemId] = world.time;
  refreshItemStats(champ);
  return { ok: true, item };
}

export type SellResult =
  | { ok: true; item: ShopItem; refund: number; undo: boolean }
  | { ok: false; error: string };

/**
 * Sells an owned item. A purchase can be undone for its full price within ten
 * seconds; after that the armory pays 70 % back. Stats are rebuilt from the
 * Entity's base sheet so no bonus is ever counted twice.
 */
export function sellItem(
  world: World,
  championId: number,
  itemId: ShopItemId,
): SellResult {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ) return { ok: false, error: "No Entity is selected." };
  if (world.over) return { ok: false, error: "The match is already over." };
  const index = champ.items.indexOf(itemId);
  if (index < 0) return { ok: false, error: "That item is not in your slots." };

  const item = SHOP_ITEM_BY_ID[itemId];
  const boughtAt = champ.itemBoughtAt[itemId];
  const undo = boughtAt !== undefined && world.time - boughtAt <= SELL_UNDO_WINDOW;
  const refund = undo ? item.cost : Math.round(item.cost * SELL_REFUND_SHARE);

  champ.items.splice(index, 1);
  delete champ.itemBoughtAt[itemId];
  champ.gold += refund;
  refreshItemStats(champ);
  return { ok: true, item, refund, undo };
}

/** Seconds after a purchase in which selling refunds the whole price. */
export const SELL_UNDO_WINDOW = 10;
/** Share of the price paid back after the undo window closes. */
export const SELL_REFUND_SHARE = 0.7;

/** Adds one item's worth of stats to a Champion. */
function applyItemEffects(champ: Champion, effects: ItemEffects, heal = true): void {
  if (effects.ad) champ.attackDamage += effects.ad;
  if (effects.ap) champ.abilityPower += effects.ap;
  if (effects.hp) {
    champ.maxHp += effects.hp;
    if (heal) champ.hp = Math.min(champ.maxHp, champ.hp + effects.hp);
  }
  if (effects.armor) champ.armor += effects.armor;
  if (effects.speed) champ.speed += effects.speed;
  if (effects.mana) {
    champ.maxMana += effects.mana;
    if (heal) champ.mana = Math.min(champ.maxMana, champ.mana + effects.mana);
  }
  if (effects.attackSpeed) {
    champ.attackInterval =
      Math.round(champ.attackInterval * (1 - effects.attackSpeed) * 1000) / 1000;
  }
  if (effects.burn) champ.emberBurn += effects.burn;
  if (effects.execute) {
    champ.executeThreshold = Math.max(champ.executeThreshold, effects.execute);
  }
  if (effects.executeBonus) {
    champ.executeBonus = Math.max(champ.executeBonus, effects.executeBonus);
  }
  if (effects.goldBonus) {
    champ.goldBonus = Math.round((champ.goldBonus + effects.goldBonus) * 1000) / 1000;
  }
  if (effects.goldPerSec) {
    champ.goldPerSec = Math.round((champ.goldPerSec + effects.goldPerSec) * 1000) / 1000;
  }
  if (effects.critChance) {
    champ.critChance = Math.min(
      CRIT_CHANCE_CAP,
      Math.round((champ.critChance + effects.critChance) * 1000) / 1000,
    );
  }
  if (effects.critMultiplier) {
    champ.critMultiplier =
      Math.round((champ.critMultiplier + effects.critMultiplier) * 1000) / 1000;
  }
}

/**
 * Rebuilds an Entity's stats from its base sheet plus every owned item. Buying
 * and selling both go through here, so the sheet can never drift.
 */
function refreshItemStats(champ: Champion): void {
  const { baseStats } = champ;
  const beforeMaxHp = champ.maxHp;
  const beforeMaxMana = champ.maxMana;
  champ.maxHp = baseStats.maxHp;
  champ.maxMana = baseStats.maxMana;
  champ.attackDamage = baseStats.attackDamage;
  champ.abilityPower = baseStats.abilityPower;
  champ.armor = baseStats.armor;
  champ.speed = baseStats.speed;
  champ.attackInterval = baseStats.attackInterval;
  champ.goldBonus = 0;
  champ.goldPerSec = CONFIG.gold.incomePerSecond;
  champ.emberBurn = 0;
  champ.executeThreshold = 0;
  champ.executeBonus = 0;
  champ.critChance = 0;
  champ.critMultiplier = CRIT_BASE_MULTIPLIER;
  for (const id of champ.items) {
    applyItemEffects(champ, SHOP_ITEM_BY_ID[id].effects, false);
  }
  // Only new health from an item heals; selling never leaves a champion above
  // the new maximum.
  champ.hp = Math.min(
    champ.maxHp,
    champ.hp + Math.max(0, champ.maxHp - beforeMaxHp),
  );
  champ.mana = Math.min(
    champ.maxMana,
    champ.mana + Math.max(0, champ.maxMana - beforeMaxMana),
  );
}

/** Applies a slot's effect. Returns false when unlearned, cooling or unaffordable. */
export function castAbility(
  world: World,
  championId: number,
  slot: AbilitySlot,
  aim: Vec2,
  now = world.time,
): boolean {
  const champ = world.entities.find((entry) => entry.id === championId);
  if (!champ || !champ.alive || world.over) return false;

  const rank = champ.ranks[slot];
  if (rank <= 0 || rank > MAX_RANK[slot]) return false;
  const ability = ENTITIES[champ.entity].abilities[slot];
  if (now < champ.silenceUntil) return false;

  // A Rite is a commitment: mana and recharge are spent when the channel
  // starts. Pressing the same Rite again gives up (full mana back, 3s
  // recovery); any other spell also ends the channel before it fires.
  if (champ.channelSlot) {
    const same = champ.channelSlot === slot;
    breakChannel(world, champ, "cancel", same ? 1 : 0.5);
    if (same) return true;
  }

  if (now < champ.cooldowns[slot] || champ.mana < ability.mana) return false;

  champ.cooldowns[slot] = now + abilityCooldown(ability, rank);
  champ.mana -= ability.mana;
  champ.recallAt = 0;

  const delta = sub2(aim, champ.pos);
  const dir = len2(delta) > 0.1 ? normalize2(delta) : champ.facing;
  champ.facing = dir;
  champ.lastCastAt = now;
  champ.lastCastSlot = slot;

  // Flashes resolve now; a Rite resolves when its channel completes.
  if (ability.channel && ability.channel > 0) {
    champ.channelSlot = slot;
    champ.channelStart = now;
    champ.channelEnd = now + ability.channel;
    champ.channelAnchor = { ...champ.pos };
    champ.channelAim = { ...aim };
    champ.channelDamage = 0;
    champ.order = null;
    world.events.push({
      type: "cast",
      team: champ.team,
      pos: { ...champ.pos },
      kind: ability.kind,
      entity: champ.entity,
    });
    return true;
  }

  resolveCast(world, champ, ability, rank, aim, dir, now);
  return true;
}

/** Resolves a cast that has already paid its mana and set its cooldown. */
function resolveCast(
  world: World,
  champ: Champion,
  ability: Ability,
  rank: number,
  aim: Vec2,
  dir: Vec2,
  now: number,
): void {
  const delta = sub2(aim, champ.pos);
  const heading = Math.atan2(dir.x, dir.z);
  const fx = ENTITY_FX[champ.entity];
  const power = rankPower(rank);
  const damage = ((ability.damage ?? 0) + (ability.ratio ?? 0) * champ.abilityPower) * power;
  const shield = ((ability.shield ?? 0) + (ability.ratio ?? 0) * champ.abilityPower) * power;
  const heal = ((ability.heal ?? 0) + (ability.ratio ?? 0) * champ.abilityPower) * power;

  switch (ability.kind) {
    case "line": {
      const range = ability.range ?? 10;
      const width = ability.width ?? 1.6;
      const end = add2(champ.pos, scale2(dir, range));
      applyAbility(world, champ, enemiesInLine(world, champ.team, champ.pos, end, width), damage, ability);
      pushBlast(world, "line", scale2(add2(champ.pos, end), 0.5), width, heading, range, champ.team, now, undefined, fx.tint);
      pushShot(world, champ.pos, end, champ.team, now + 0.18);
      pushProjectile(world, champ.pos, end, champ.team, fx.trail, fx.tint);
      break;
    }
    case "cone": {
      const range = ability.range ?? 7;
      const half = ability.halfAngle ?? 0.6;
      applyAbility(world, champ, enemiesInCone(world, champ.team, champ.pos, dir, range, half), damage, ability);
      pushBlast(world, "cone", champ.pos, range, heading, half * 2, champ.team, now, undefined, fx.tint);
      break;
    }
    case "nova": {
      const radius = ability.radius ?? 4;
      applyAbility(world, champ, enemiesInRadius(world, champ.team, champ.pos, radius), damage, ability);
      // A standard bearer's shout quickens the caster as well as hurting the ring.
      if (ability.haste) {
        champ.hasteUntil = now + (ability.duration ?? 3);
        champ.hastePower = ability.haste * power;
      }
      pushBlast(world, "nova", champ.pos, radius, heading, radius, champ.team, now, undefined, fx.tint);
      break;
    }
    case "blink": {
      // An instant step out of the world: no damage, no channel, no wind-up.
      const range = ability.range ?? 6;
      const travel = Math.min(len2(delta), range);
      const dest = clamp2(
        add2(champ.pos, scale2(dir, travel)),
        MAP.minX,
        MAP.maxX,
        MAP.minZ,
        MAP.maxZ,
      );
      pushBlast(
        world,
        "line",
        scale2(add2(champ.pos, dest), 0.5),
        1.4,
        heading,
        len2(sub2(dest, champ.pos)),
        champ.team,
        now,
        0.32,
        fx.tint,
      );
      champ.pos = dest;
      pushBlast(world, "nova", dest, 1.7, heading, 1.7, champ.team, now, undefined, fx.tint);
      break;
    }
    case "beam": {
      const spec = ability.beam;
      if (!spec) break;
      const range = Math.max(2, spec.range);
      const end = add2(champ.pos, scale2(dir, range));
      world.beams.push({
        id: world.nextId++,
        sourceId: champ.id,
        team: champ.team,
        dir: { ...dir },
        range,
        width: spec.width,
        bornAt: now,
        until: now + spec.duration,
        nextTickAt: now,
        damagePerSecond: (spec.damagePerSecond + (ability.ratio ?? 0) * champ.abilityPower) * power,
        silence: spec.silence,
        ability,
        tint: fx.tint,
      });
      pushBlast(
        world,
        "line",
        scale2(add2(champ.pos, end), 0.5),
        spec.width,
        heading,
        range,
        champ.team,
        now,
        0.3,
        fx.tint,
      );
      pushProjectile(world, champ.pos, end, champ.team, fx.trail, fx.tint);
      break;
    }
    case "ground": {
      const range = ability.range ?? 8;
      const radius = ability.radius ?? 4;
      const dist = Math.min(len2(delta), range);
      const center = add2(champ.pos, scale2(dir, dist));
      if (ability.delay && ability.delay > 0) {
        // Telegraph now, land later: the warning ring is drawn at once while
        // the damage, the root and the zone wait for the timer to finish.
        pushBlast(
          world,
          "ground",
          center,
          radius,
          heading,
          radius,
          champ.team,
          now,
          ability.delay,
          fx.tint,
        );
        world.detonations.push({
          id: world.nextId++,
          sourceId: champ.id,
          team: champ.team,
          pos: { ...center },
          radius,
          at: now + ability.delay,
          damage,
          heal: ability.heal ? heal : 0,
          ability,
          tint: fx.tint,
        });
      } else {
        applyAbility(world, champ, enemiesInRadius(world, champ.team, center, radius), damage, ability);
        if (ability.heal) restorePools(world, champ, heal, 0);
        if (ability.ward) {
          world.zones.push({
            id: world.nextId++,
            team: champ.team,
            pos: { ...center },
            radius,
            bornAt: now,
            until: now + ability.ward.duration,
            nextTickAt: now + 0.5,
            damagePerSecond: 0,
            sourceId: champ.id,
            tint: fx.tint,
            kind: "ward",
            healPerSecond: ability.ward.healPerSecond,
            haste: ability.ward.haste,
          });
        }
        if (ability.zone) {
          world.zones.push({
            id: world.nextId++,
            team: champ.team,
            pos: { ...center },
            radius,
            bornAt: now,
            until: now + ability.zone.duration,
            nextTickAt: now + 0.5,
            damagePerSecond: ability.zone.damagePerSecond,
            slow: ability.zone.slow,
            sourceId: champ.id,
            tint: fx.tint,
          });
        }
        pushBlast(world, "ground", center, radius, heading, radius, champ.team, now, undefined, fx.tint);
        pushShot(world, champ.pos, center, champ.team, now + 0.25);
        pushProjectile(world, champ.pos, center, champ.team, fx.trail, fx.tint);
      }
      if (ability.tether) {
        const bound = nearestUnit(
          world,
          champ.pos,
          otherTeam(champ.team),
          ability.tether.range,
          ["champion"],
        );
        if (bound) {
          world.tethers.push({
            id: world.nextId++,
            sourceId: champ.id,
            targetId: bound.id,
            until: now + ability.tether.duration,
            nextTickAt: now + 0.5,
            damagePerSecond: ability.tether.damagePerSecond,
            range: ability.tether.range,
            slow: ability.tether.slow,
            tint: fx.tint,
          });
        }
      }
      break;
    }
    case "dash": {
      const width = ability.width ?? 2;
      const hops = Math.max(1, Math.floor(ability.dashes ?? 1));
      const hopLength = (ability.dash ?? 6) / hops;
      const struck = new Set<number>();
      for (let hop = 0; hop < hops; hop++) {
        const from = champ.pos;
        const to = clamp2(
          add2(from, scale2(dir, hopLength)),
          MAP.minX,
          MAP.maxX,
          MAP.minZ,
          MAP.maxZ,
        );
        if (dist2(from, to) < 0.05) break;
        const victims = allUnits(world).filter(
          (unit) =>
            unit.alive &&
            unit.team !== champ.team &&
            !struck.has(unit.id) &&
            (unit.kind === "champion" || unit.kind === "minion" || unit.kind === "creep") &&
            segmentDistance(unit.pos, from, to) <= width / 2 + unit.radius,
        );
        for (const victim of victims) struck.add(victim.id);
        champ.pos = to;
        applyAbility(world, champ, victims, damage, ability);
        // One afterimage per hop: the trail reads as three steps, not one slide.
        pushBlast(
          world,
          fx.dash,
          scale2(add2(from, to), 0.5),
          width,
          heading,
          len2(sub2(to, from)),
          champ.team,
          now + hop * 0.03,
          0.32,
          fx.tint,
        );
      }
      break;
    }
    case "shield": {
      champ.shield += shield;
      champ.shieldUntil = now + (ability.duration ?? 3);
      pushBlast(world, "shield", champ.pos, 1.9, 0, 0, champ.team, now, undefined, fx.tint);
      break;
    }
    case "haste": {
      champ.hasteUntil = now + (ability.duration ?? 3);
      champ.hastePower = (ability.haste ?? 0.4) * power;
      pushBlast(world, "haste", champ.pos, 1.9, 0, 0, champ.team, now, undefined, fx.tint);
      break;
    }
    case "heal": {
      restorePools(world, champ, heal, 0);
      if (ability.cleanse) {
        champ.slowUntil = 0;
        champ.rootUntil = 0;
        champ.silenceUntil = 0;
      }
      pushBlast(world, "heal", champ.pos, ability.radius ?? 2.2, 0, 0, champ.team, now, undefined, fx.tint);
      break;
    }
  }

  world.events.push({
    type: "cast",
    team: champ.team,
    pos: { ...champ.pos },
    kind: ability.kind,
    entity: champ.entity,
  });
}

/** Finishes a channel: the Rite resolves exactly like an instant cast. */
function completeChannel(world: World, champ: Champion): void {
  const slot = champ.channelSlot;
  if (!slot) return;
  const ability = ENTITIES[champ.entity].abilities[slot];
  const aim = { ...champ.channelAim };
  champ.channelSlot = null;
  champ.channelEnd = 0;
  champ.channelDamage = 0;
  const now = world.time;
  const delta = sub2(aim, champ.pos);
  const dir = len2(delta) > 0.1 ? normalize2(delta) : champ.facing;
  champ.facing = dir;
  champ.lastCastAt = now;
  champ.lastCastSlot = slot;
  resolveCast(world, champ, ability, champ.ranks[slot], aim, dir, now);
}

/**
 * Ends a channel without resolving it: refunds part of the mana and replaces
 * the long recharge with the short broken-channel recovery.
 */
export function breakChannel(
  world: World,
  champ: Champion,
  reason: "damage" | "root" | "silence" | "move" | "cancel",
  refundShare?: number,
): void {
  const slot = champ.channelSlot;
  if (!slot) return;
  const ability = ENTITIES[champ.entity].abilities[slot];
  const share = refundShare ?? ability.refund ?? 0.5;
  champ.mana = Math.min(champ.maxMana, champ.mana + ability.mana * share);
  const recovery = reason === "cancel" ? 3 : (ability.brokenCooldown ?? 5);
  champ.cooldowns[slot] = world.time + recovery;
  champ.channelSlot = null;
  champ.channelEnd = 0;
  champ.channelDamage = 0;
  world.events.push({
    type: "riteBroken",
    team: champ.team,
    pos: { ...champ.pos },
    entity: champ.entity,
    recovery,
  });
}

function applyAbility(
  world: World,
  champ: Champion | null,
  victims: Unit[],
  damage: number,
  ability: Ability,
): void {
  const sourceId = champ?.id ?? 0;
  for (const victim of victims) {
    if (!victim.alive) continue;
    // Execute thresholds check the health the victim has on arrival, so a
    // Soul Toll on a low champion hits harder than the same cast at full HP.
    const execute =
      ability.execute &&
      victim.hp / Math.max(1, victim.maxHp) <= ability.execute.threshold
        ? 1 + ability.execute.bonus
        : 1;
    dealDamage(world, champ, victim, damage * execute, "ability", execute > 1);
    if (!victim.alive || victim.kind !== "champion") continue;
    if (ability.slow) {
      victim.slowUntil = Math.max(victim.slowUntil, world.time + ability.slow.duration);
      victim.slowPower = Math.max(victim.slowPower, ability.slow.amount);
    }
    if (ability.root) {
      victim.rootUntil = Math.max(victim.rootUntil, world.time + ability.root);
    }
    if (ability.silence) {
      victim.silenceUntil = Math.max(victim.silenceUntil, world.time + ability.silence);
    }
    if (ability.dot) {
      const existing = victim.dots.find((dot) => dot.sourceId === sourceId);
      if (existing) {
        existing.until = Math.max(existing.until, world.time + ability.dot.duration);
        existing.damagePerSecond = Math.max(
          existing.damagePerSecond,
          ability.dot.damagePerSecond,
        );
      } else {
        victim.dots.push({
          id: world.nextId++,
          until: world.time + ability.dot.duration,
          nextTickAt: world.time + 0.5,
          damagePerSecond: ability.dot.damagePerSecond,
          sourceId,
        });
      }
    }
  }
}

/** Applies every delayed ground spell whose timer has run out. */
function stepDetonations(world: World): void {
  for (const entry of [...world.detonations]) {
    if (world.time < entry.at) continue;
    const source = world.entities.find((champ) => champ.id === entry.sourceId) ?? null;
    applyAbility(
      world,
      source,
      enemiesInRadius(world, entry.team, entry.pos, entry.radius),
      entry.damage,
      entry.ability,
    );
    if (source && entry.heal > 0) {
      restorePools(world, source, entry.heal, 0);
    }
    if (entry.ability.zone) {
      world.zones.push({
        id: world.nextId++,
        team: entry.team,
        pos: { ...entry.pos },
        radius: entry.radius,
        bornAt: world.time,
        until: world.time + entry.ability.zone.duration,
        nextTickAt: world.time + 0.5,
        damagePerSecond: entry.ability.zone.damagePerSecond,
        slow: entry.ability.zone.slow,
        sourceId: entry.sourceId,
        tint: entry.tint,
      });
    }
    pushBlast(
      world,
      "ground",
      entry.pos,
      entry.radius,
      0,
      entry.radius,
      entry.team,
      world.time,
      0.6,
      entry.tint,
    );
  }
}

/** Drains each tether while the pair stays in range; snaps when they part. */
function stepTethers(world: World): void {
  for (const tether of world.tethers) {
    const source = world.entities.find((champ) => champ.id === tether.sourceId);
    const target = world.entities.find((champ) => champ.id === tether.targetId);
    if (
      !source ||
      !target ||
      !source.alive ||
      !target.alive ||
      world.time >= tether.until ||
      dist2(source.pos, target.pos) > tether.range
    ) {
      tether.until = 0;
      continue;
    }
    if (world.time < tether.nextTickAt) continue;
    tether.nextTickAt = world.time + 0.5;
    dealDamage(world, source, target, tether.damagePerSecond * 0.5, "ability");
    if (tether.slow) {
      target.slowUntil = Math.max(target.slowUntil, world.time + 0.6);
      target.slowPower = Math.max(target.slowPower, tether.slow);
    }
  }
}

/** Ticks every held beam; the beam follows the caster until it expires. */
function stepBeams(world: World): void {
  for (const beam of world.beams) {
    const source = world.entities.find((champ) => champ.id === beam.sourceId);
    if (!source || !source.alive || world.time >= beam.until) {
      beam.until = 0;
      continue;
    }
    if (world.time < beam.nextTickAt) continue;
    beam.nextTickAt = world.time + 0.5;
    const end = add2(source.pos, scale2(beam.dir, beam.range));
    const victims = enemiesInLine(world, beam.team, source.pos, end, beam.width);
    applyAbility(world, source, victims, beam.damagePerSecond * 0.5, beam.ability);
    if (beam.silence) {
      for (const victim of victims) {
        if (victim.alive && victim.kind === "champion") {
          victim.silenceUntil = Math.max(victim.silenceUntil, world.time + 0.6);
        }
      }
    }
    pushShot(world, source.pos, end, beam.team, world.time + 0.5);
  }
}

function enemiesInRadius(world: World, team: Team, center: Vec2, radius: number): Unit[] {
  return allUnits(world).filter(
    (unit) =>
      unit.alive &&
      unit.team !== team &&
      (unit.kind === "champion" || unit.kind === "minion" || unit.kind === "creep") &&
      dist2(unit.pos, center) <= radius + unit.radius,
  );
}

function enemiesInLine(
  world: World,
  team: Team,
  from: Vec2,
  to: Vec2,
  width: number,
): Unit[] {
  return allUnits(world).filter(
    (unit) =>
      unit.alive &&
      unit.team !== team &&
      (unit.kind === "champion" || unit.kind === "minion" || unit.kind === "creep") &&
      segmentDistance(unit.pos, from, to) <= width / 2 + unit.radius,
  );
}

function enemiesInCone(
  world: World,
  team: Team,
  from: Vec2,
  dir: Vec2,
  range: number,
  halfAngle: number,
): Unit[] {
  return allUnits(world).filter((unit) => {
    if (!unit.alive || unit.team === team) return false;
    if (unit.kind !== "champion" && unit.kind !== "minion" && unit.kind !== "creep") return false;
    const rel = sub2(unit.pos, from);
    const distance = len2(rel);
    if (distance > range + unit.radius) return false;
    if (distance < 0.2) return true;
    const cosine = Math.max(-1, Math.min(1, dot2(normalize2(rel), dir)));
    return Math.acos(cosine) <= halfAngle;
  });
}

export function nearestUnit(
  world: World,
  from: Vec2,
  team: Team,
  range: number,
  kinds?: UnitKind[],
): Unit | null {
  let best: Unit | null = null;
  let bestDistance = range;
  for (const unit of allUnits(world)) {
    if (!unit.alive || unit.team !== team) continue;
    if (kinds && !kinds.includes(unit.kind)) continue;
    const distance = dist2(from, unit.pos);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = unit;
    }
  }
  return best;
}

/** One pooled combat-text event; the client turns it into a rising number. */
function pushCombatText(
  world: World,
  target: Unit,
  amount: number,
  variant: CombatTextVariant,
  source: UnitKind | null = null,
): void {
  const rounded = Math.round(amount);
  if (rounded <= 0) return;
  world.events.push({
    type: "combatText",
    team: target.team,
    pos: { ...target.pos },
    targetId: target.id,
    target: target.kind,
    amount: rounded,
    variant,
    source,
  });
}

/**
 * Adds health and mana and reports only what the pools actually took, so a
 * heal at full health never prints a fake "+0" or the raw ability number.
 */
function restorePools(world: World, champ: Champion, hp: number, mana: number): void {
  const healed = Math.max(0, Math.min(champ.maxHp - champ.hp, hp));
  const restored = Math.max(0, Math.min(champ.maxMana - champ.mana, mana));
  champ.hp += healed;
  champ.mana += restored;
  if (healed > 0) pushCombatText(world, champ, healed, "heal");
  if (restored > 0) pushCombatText(world, champ, restored, "mana");
}

export function dealDamage(
  world: World,
  source: Unit | null,
  target: Unit,
  amount: number,
  kind: "attack" | "ability",
  /** Ability executes tag their blow so the client can paint it deep red. */
  trueDamage = false,
  /** Basic attacks that rolled a crit paint gold and hit harder. */
  crit = false,
): number {
  if (!target.alive || amount <= 0) return 0;

  let remaining = amount;
  let executed = trueDamage;
  if (
    source?.kind === "champion" &&
    source.executeThreshold > 0 &&
    target.kind !== "tower" &&
    target.kind !== "nexus" &&
    target.hp / Math.max(1, target.maxHp) <= source.executeThreshold
  ) {
    remaining *= 1 + source.executeBonus;
    executed = true;
  }
  if (target.kind === "champion" && kind === "attack") {
    remaining *= 100 / (100 + target.armor);
  }
  let absorbed = 0;
  if (target.kind === "champion" && target.shield > 0) {
    absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
    if (target.shield <= 0) {
      target.shield = 0;
      target.shieldUntil = 0;
    }
  }

  const dealt = Math.min(target.hp, remaining);
  target.hp -= remaining;
  // The number is the health the hit actually removed (after armour, after
  // the shield), and an absorbed shield is its own blue number.
  if (dealt > 0) {
    pushCombatText(
      world,
      target,
      dealt,
      executed ? "true" : crit ? "crit" : kind === "attack" ? "attack" : "ability",
      source?.kind ?? null,
    );
  }
  if (absorbed > 0) pushCombatText(world, target, absorbed, "shield", source?.kind ?? null);
  // Damage from the other team breaks a Rite once it passes its threshold.
  if (target.kind === "champion" && target.channelSlot && dealt > 0) {
    if (!source || source.team !== target.team) {
      target.channelDamage += dealt;
      const channeled = ENTITIES[target.entity].abilities[target.channelSlot];
      const threshold = (channeled.breakOnDamage ?? 0.1) * target.maxHp;
      if (target.channelDamage >= threshold) breakChannel(world, target, "damage");
    }
  }
  if (target.kind === "champion" && target.recallAt > 0 && source && source.team !== target.team) {
    target.recallAt = 0;
  }
  if (target.kind === "creep") target.lastHitAt = world.time;
  if (source?.kind === "champion") source.damageDealt += dealt;
  if (target.kind === "champion" && source?.kind === "champion" && source.team !== target.team) {
    // Kill and assist credit lives on the victim, so a tower or a wave landing
    // the last hit no longer steals the gold from the Entity that fought it.
    const credit = target.creditedDamage.find((entry) => entry.championId === source.id);
    if (credit) {
      credit.amount += dealt;
      credit.at = world.time;
    } else {
      target.creditedDamage.push({ championId: source.id, amount: dealt, at: world.time });
    }
    // Hitting an allied unit in a tower's reach pulls that tower onto you.
    for (const tower of world.towers) {
      if (!tower.alive || tower.team !== target.team) continue;
      if (dist2(tower.pos, source.pos) > tower.range) continue;
      tower.provokedId = source.id;
      tower.provokedUntil = world.time + CONFIG.tower.aggroHold;
    }
  }
  // Champion swings and minion chip damage are the cues worth hearing; tower
  // beams and hub beams already have their own sound or none at all.
  if (
    dealt > 0 &&
    (source?.kind === "champion" || (target.kind === "champion" && source?.kind === "minion"))
  ) {
    world.events.push({
      type: "hit",
      team: source?.team ?? target.team,
      pos: { ...target.pos },
      kind,
      target: target.kind,
      amount: dealt,
    });
  }
  if (target.hp <= 0) killUnit(world, source, target);
  return dealt;
}

function killUnit(world: World, source: Unit | null, target: Unit): void {
  if (!target.alive) return;
  target.hp = 0;
  target.alive = false;

  if (target.kind === "champion") {
    world.events.push({
      type: "death",
      team: target.team,
      pos: { ...target.pos },
      kind: "champion",
      entity: target.entity,
    });
    target.deaths += 1;
    target.shield = 0;
    target.order = null;
    target.channelSlot = null;
    target.channelEnd = 0;
    target.channelDamage = 0;
    target.respawnAt = world.time + CONFIG.respawnBase + target.level * CONFIG.respawnPerLevel;
    const credits = target.creditedDamage.filter(
      (entry) => world.time - entry.at <= CONFIG.gold.assistWindow,
    );
    // If a tower, a wave or the hub lands the last hit, the most recent
    // credited champion still owns the kill and its bounty.
    const killer =
      (source?.kind === "champion" ? source : null) ??
      [...credits]
        .sort((a, b) => b.at - a.at)
        .map((entry) => world.entities.find((champ) => champ.id === entry.championId))
        .find((champ): champ is Champion => Boolean(champ)) ??
      null;
    let bounty = 0;
    let repeatNote = "";
    const paidMultiplier = target.bountyMultiplier;
    if (killer) {
      killer.kills += 1;
      addXp(killer, CONFIG.xp.championKill + target.level * CONFIG.xp.perVictimLevel, world);
      bounty = Math.round(
        (CONFIG.gold.champion + target.level * CONFIG.gold.perVictimLevel) *
          paidMultiplier *
          (1 + killer.goldBonus),
      );
      killer.gold += bounty;
      killer.goldEarned += bounty;
      // Getting a kill restores the killer's own worth.
      killer.bountyMultiplier = 1;
      if (paidMultiplier < 1) {
        repeatNote = ` · reduced ×${Math.round(paidMultiplier * 100)}%`;
      }
    }
    // Every other teammate who damaged the victim in the window gets an assist.
    const helpers: Champion[] = [];
    if (killer) {
      for (const entry of credits) {
        if (entry.championId === killer.id) continue;
        const helper = world.entities.find((champ) => champ.id === entry.championId);
        if (!helper || helper.team !== killer.team || helpers.includes(helper)) continue;
        helpers.push(helper);
        helper.assists += 1;
        const assistGold = Math.round(CONFIG.gold.assist * (1 + helper.goldBonus));
        helper.gold += assistGold;
        helper.goldEarned += assistGold;
        addXp(helper, CONFIG.xp.assist, world);
      }
    }
    target.creditedDamage = [];
    // The Entity that keeps dying becomes worth less until it kills someone.
    target.bountyMultiplier = Math.max(
      CONFIG.gold.minMultiplier,
      target.bountyMultiplier - CONFIG.gold.repeatStep,
    );
    const assistNote =
      helpers.length > 0
        ? ` · ${helpers.length} assist${helpers.length > 1 ? "s" : ""}`
        : "";
    const tone = killer
      ? killer.team === "ally"
        ? "ally"
        : "enemy"
      : target.team === "ally"
        ? "enemy"
        : "ally";
    pushFeed(
      world,
      `${ENTITIES[target.entity].name} was slain${killer ? ` by ${ENTITIES[killer.entity].name}` : ""}${
        bounty > 0 ? ` · +${bounty} gold${repeatNote}` : ""
      }${assistNote}`,
      tone,
    );
    return;
  }

  if (target.kind === "creep") {
    const killer = source?.kind === "champion" ? source : null;
    world.events.push({ type: "death", team: target.team, pos: { ...target.pos }, kind: "creep" });
    target.targetId = null;
    target.respawnAt = world.time + CONFIG.creep.respawn;
    if (killer) {
      addXp(killer, CONFIG.creep.xp, world);
      const creepGold = Math.round(CONFIG.creep.gold * (1 + killer.goldBonus));
      killer.gold += creepGold;
      killer.goldEarned += creepGold;
      killer.cs += 1;
      pushFeed(
        world,
        `${target.name} felled · +${CONFIG.creep.gold} gold`,
        killer.team === "ally" ? "ally" : "enemy",
      );
    }
    return;
  }

  if (target.kind === "minion") {
    const killer = source?.kind === "champion" ? source : null;
    world.events.push({ type: "death", team: target.team, pos: { ...target.pos }, kind: "minion" });
    for (const champ of world.entities) {
      if (!champ.alive || champ.team === target.team) continue;
      if (dist2(champ.pos, target.pos) > CONFIG.minion.shareRange) continue;
      addXp(champ, CONFIG.minion.shareXp, world);
      if (champ === killer) champ.cs += 1;
    }
    if (killer) {
      addXp(killer, CONFIG.minion.lastHitXp, world);
      const minionGold = Math.round(CONFIG.gold.minion * (1 + killer.goldBonus));
      killer.gold += minionGold;
      killer.goldEarned += minionGold;
    }
    return;
  }

  if (target.kind === "tower") {
    const destroyer = source?.kind === "champion" ? source : null;
    world.events.push({ type: "towerDown", team: target.team, pos: { ...target.pos } });
    for (const champ of world.entities) {
      if (champ.team === target.team) continue;
      const teamGold = Math.round(CONFIG.gold.towerTeam * (1 + champ.goldBonus));
      champ.gold += teamGold;
      champ.goldEarned += teamGold;
    }
    const bonus = destroyer
      ? Math.round(CONFIG.gold.towerDestroyer * (1 + destroyer.goldBonus))
      : 0;
    if (destroyer) {
      destroyer.gold += bonus;
      destroyer.goldEarned += bonus;
    }
    pushFeed(
      world,
      `${target.team === "enemy" ? "Enemy" : "Allied"} tower destroyed · +${CONFIG.gold.towerTeam} team gold${
        destroyer ? ` (+${bonus} to ${ENTITIES[destroyer.entity].name})` : ""
      }`,
      target.team === "enemy" ? "ally" : "enemy",
    );
    return;
  }

  world.events.push({ type: "nexusDown", team: target.team, pos: { ...target.pos } });
  world.over = target.team === "enemy" ? "victory" : "defeat";
  pushFeed(world, target.team === "enemy" ? "The enemy Nexus shatters" : "Your Nexus shatters", "system");
}

export function addXp(champ: Champion, amount: number, world?: World): void {
  champ.xp += amount;
  while (champ.level < CONFIG.maxLevel && champ.xp >= xpToNext(champ.level)) {
    champ.xp -= xpToNext(champ.level);
    levelUp(champ, world);
  }
}

export function levelUp(champ: Champion, world?: World): void {
  if (champ.level >= CONFIG.maxLevel) return;
  const def = ENTITIES[champ.entity];
  champ.level += 1;
  champ.maxHp += def.hpPerLevel;
  champ.hp = Math.min(champ.maxHp, champ.hp + def.hpPerLevel * 0.7);
  champ.maxMana += def.manaPerLevel;
  champ.mana = Math.min(champ.maxMana, champ.mana + def.manaPerLevel);
  champ.attackDamage += def.adPerLevel;
  champ.abilityPower += def.apPerLevel;
  champ.armor += def.armorPerLevel;
  champ.abilityPoints += 1;
  world?.events.push({
    type: "levelUp",
    team: champ.team,
    pos: { ...champ.pos },
    level: champ.level,
  });
}

function respawnChampion(world: World, champ: Champion): void {
  const base = champ.team === "ally" ? MAP.allyNexus : MAP.enemyNexus;
  champ.pos = v2(base.x + (champ.team === "ally" ? 4 : -4), champ.laneZ);
  champ.alive = true;
  champ.hp = champ.maxHp;
  champ.mana = champ.maxMana;
  champ.shield = 0;
  champ.shieldUntil = 0;
  champ.hasteUntil = 0;
  champ.slowUntil = 0;
  champ.slowPower = 0;
  champ.rootUntil = 0;
  champ.silenceUntil = 0;
  champ.order = null;
  champ.recallAt = 0;
  champ.autoAttack = true;
  champ.creditedDamage = [];
  champ.attackReadyAt = world.time;
  champ.cooldowns = { q: 0, w: 0, e: 0, r: 0 };
  pushFeed(world, `${ENTITIES[champ.entity].name} returns to the lane`, champ.team === "ally" ? "ally" : "enemy");
}

function pushShot(world: World, from: Vec2, to: Vec2, team: Team, until = world.time + 0.1): void {
  world.shots.push({
    id: world.nextId++,
    from: { ...from },
    to: { ...to },
    team,
    until: Math.max(until, world.time + 0.03),
  });
}

function pushProjectile(
  world: World,
  from: Vec2,
  to: Vec2,
  team: Team,
  kind: Projectile["kind"],
  tint?: number,
): void {
  const travel =
    kind === "beam" ? 0.12 : kind === "spark" ? 0.14 : kind === "arc" ? 0.13 : 0.17;
  world.projectiles.push({
    id: world.nextId++,
    from: { ...from },
    to: { ...to },
    team,
    kind,
    bornAt: world.time,
    until: world.time + travel,
    tint,
  });
}

function pushBlast(
  world: World,
  kind: BlastKind,
  pos: Vec2,
  radius: number,
  angle: number,
  length: number,
  team: Team,
  now: number,
  life = 0.55,
  tint?: number,
): void {
  world.blasts.push({
    id: world.nextId++,
    kind,
    pos: { ...pos },
    radius,
    angle,
    length,
    team,
    bornAt: now,
    until: now + life,
    tint,
  });
}

function pushFeed(world: World, text: string, tone: FeedItem["tone"]): void {
  world.feed = [...world.feed, { id: world.nextId++, text, tone, until: world.time + 7 }].slice(-5);
}
