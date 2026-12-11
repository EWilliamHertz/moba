/**
 * The first four Entities of the Glimmerfall roster, built from the card set's
 * named entities and factions (Solari gold, Umbri violet).
 */
export type Faction = "Solari" | "Umbri" | "Terra" | "Aether";
export type EntityId =
  | "vanguard"
  | "courier"
  | "seraph"
  | "nightfall"
  | "solari-legionnaire"
  | "umbri-thrall"
  | "gilded-pegasus"
  | "void-stalker";
export type AbilitySlot = "q" | "w" | "e" | "r";
export type AbilityKind =
  | "line"
  | "cone"
  | "nova"
  | "ground"
  | "dash"
  | "shield"
  | "haste"
  | "heal"
  /** Instant reposition with no damage: the Flash that answers a Rite. */
  | "blink"
  /** A held line that keeps ticking for its duration. Rites only. */
  | "beam";

export interface Ability {
  slot: AbilitySlot;
  name: string;
  description: string;
  kind: AbilityKind;
  cooldown: number;
  mana: number;
  /** flat damage plus a share of ability power */
  damage?: number;
  ratio?: number;
  shield?: number;
  heal?: number;
  radius?: number;
  range?: number;
  width?: number;
  dash?: number;
  duration?: number;
  halfAngle?: number;
  /** additive movement bonus while active, e.g. 0.4 = +40 % */
  haste?: number;
  /** Movement debuff applied to enemy champions. */
  slow?: { amount: number; duration: number };
  /** Seconds the victims cannot move (they can still attack). */
  root?: number;
  /** Seconds the victims cannot cast. */
  silence?: number;
  /** Cleanses the caster's own slow, root and silence. */
  cleanse?: boolean;
  /** Leaves a lingering damaging patch at the impact point. */
  zone?: { duration: number; damagePerSecond: number; slow?: number };
  /**
   * Seconds of warning before a ground spell lands. The telegraph ring is
   * drawn at once, the damage and control arrive when the timer ends, so the
   * victim has a window to step out.
   */
  delay?: number;
  /** Damage over time applied to every champion the spell hits. */
  dot?: { duration: number; damagePerSecond: number };
  /** Bonus damage against targets already below the health threshold. */
  execute?: { threshold: number; bonus: number };
  /** Short hops instead of one long dash; one afterimage per hop. */
  dashes?: number;
  /** Binds the nearest enemy champion to the caster and drains them. */
  tether?: { duration: number; damagePerSecond: number; range: number; slow?: number };
  /**
   * Seconds the caster must stand still before a Rite resolves. Flashes never
   * set this: an instant answer is the whole point of a Flash.
   */
  channel?: number;
  /** Share of mana refunded when the channel breaks. Default 0.5. */
  refund?: number;
  /** Recovery recharge after a broken channel, in seconds. */
  brokenCooldown?: number;
  /** Enemy damage (share of max HP) that breaks the channel. */
  breakOnDamage?: number;
  /** A held line: damage per second while the beam stays up. */
  beam?: {
    duration: number;
    damagePerSecond: number;
    width: number;
    range: number;
    silence?: number;
  };
  /** A friendly zone: the mirror of `zone`, healing and hastening allies. */
  ward?: { duration: number; healPerSecond: number; haste?: number };
}

/** Rites live in R; every other slot is an instant Flash. */
export function isRite(slot: AbilitySlot): boolean {
  return slot === "r";
}

/** Spells that bind to the caster and can be alt-cast on yourself. */
export function bindsToSelf(ability: Ability): boolean {
  return ability.kind === "shield" || ability.kind === "heal" || ability.kind === "haste";
}

export interface EntityDef {
  id: EntityId;
  name: string;
  title: string;
  faction: Faction;
  role: string;
  blurb: string;
  ranged: boolean;
  maxHp: number;
  maxMana: number;
  attackDamage: number;
  abilityPower: number;
  armor: number;
  speed: number;
  range: number;
  attackInterval: number;
  radius: number;
  hpPerLevel: number;
  manaPerLevel: number;
  adPerLevel: number;
  apPerLevel: number;
  armorPerLevel: number;
  /** render palette */
  color: number;
  accent: number;
  cloth: number;
  abilities: Record<AbilitySlot, Ability>;
}

export const ENTITIES: Record<EntityId, EntityDef> = {
  vanguard: {
    id: "vanguard",
    name: "Solari Vanguard",
    title: "First Spear of the Sunspire",
    faction: "Solari",
    role: "Bruiser · melee",
    blurb: "A spear-first bruiser who walks into the wave and dares it to answer.",
    ranged: false,
    maxHp: 700,
    maxMana: 260,
    attackDamage: 64,
    abilityPower: 18,
    armor: 32,
    speed: 6.4,
    range: 2.8,
    attackInterval: 1.05,
    radius: 0.62,
    hpPerLevel: 95,
    manaPerLevel: 40,
    adPerLevel: 5,
    apPerLevel: 7,
    armorPerLevel: 5,
    color: 0xf2a900,
    accent: 0xffe6a3,
    cloth: 0x2a1f10,
    abilities: {
      q: {
        slot: "q",
        name: "Sunspire Thrust",
        description: "Dash forward, spearing everything on the road.",
        kind: "dash",
        cooldown: 7,
        mana: 40,
        damage: 55,
        ratio: 0.5,
        dash: 6.5,
        width: 2.2,
      },
      w: {
        slot: "w",
        name: "Solar Guard",
        description: "Wrap yourself in dawnlight: a shield that eats damage.",
        kind: "shield",
        cooldown: 12,
        mana: 50,
        shield: 80,
        ratio: 0.6,
        duration: 3.5,
      },
      e: {
        slot: "e",
        name: "Radiant Cleave",
        description:
          "Sweep the spear in a ring, slowing nearby enemies by 35% and leaving them burning for 3s.",
        kind: "nova",
        cooldown: 9,
        mana: 60,
        damage: 70,
        ratio: 0.6,
        radius: 4.2,
        slow: { amount: 0.35, duration: 2.5 },
        dot: { duration: 3, damagePerSecond: 14 },
      },
      r: {
        slot: "r",
        name: "First Dawn",
        description:
          "Channel 1.0s, then dawn falls after 1.2s of warning: pins enemies caught in it, then burns the patch for 4s.",
        kind: "ground",
        cooldown: 55,
        mana: 110,
        damage: 160,
        ratio: 0.9,
        radius: 5.2,
        range: 7,
        channel: 1,
        delay: 1.2,
        breakOnDamage: 0.12,
        brokenCooldown: 6,
        root: 1.2,
        zone: { duration: 4, damagePerSecond: 16 },
      },
    },
  },
  courier: {
    id: "courier",
    name: "Emberwing Courier",
    title: "Herald of the Burning Road",
    faction: "Solari",
    role: "Mage · ranged",
    blurb: "Burns the road behind him and punishes anyone standing in a straight line.",
    ranged: true,
    maxHp: 570,
    maxMana: 380,
    attackDamage: 50,
    abilityPower: 26,
    armor: 22,
    speed: 6.2,
    range: 8.5,
    attackInterval: 1.3,
    radius: 0.55,
    hpPerLevel: 78,
    manaPerLevel: 50,
    adPerLevel: 3,
    apPerLevel: 9,
    armorPerLevel: 3.5,
    color: 0xe8703a,
    accent: 0xffc46b,
    cloth: 0x3a1410,
    abilities: {
      q: {
        slot: "q",
        name: "Burning Road",
        description:
          "Send a searing line down the lane. Champions it crosses burn for 2.5s.",
        kind: "line",
        cooldown: 6,
        mana: 45,
        damage: 70,
        ratio: 0.65,
        range: 11,
        width: 1.8,
        dot: { duration: 2.5, damagePerSecond: 12 },
      },
      w: {
        slot: "w",
        name: "Courier's Haste",
        description: "The burning road carries you: a burst of movement speed.",
        kind: "haste",
        cooldown: 11,
        mana: 40,
        duration: 3,
        haste: 0.4,
        radius: 2.4,
      },
      e: {
        slot: "e",
        name: "Ember Volley",
        description: "A cone of embers, thrown at whatever the courier faces.",
        kind: "cone",
        cooldown: 8,
        mana: 55,
        damage: 80,
        ratio: 0.6,
        range: 8,
        halfAngle: 0.6,
      },
      r: {
        slot: "r",
        name: "Burning Sky",
        description:
          "Channel 1.2s; the sky catches fire after 1.4s more: a 7s burning field that slows anyone standing in it.",
        kind: "ground",
        cooldown: 65,
        mana: 120,
        damage: 180,
        ratio: 0.9,
        radius: 4.8,
        range: 9,
        channel: 1.2,
        delay: 1.4,
        breakOnDamage: 0.1,
        brokenCooldown: 6,
        zone: { duration: 7, damagePerSecond: 30, slow: 0.25 },
      },
    },
  },
  seraph: {
    id: "seraph",
    name: "Citadel Seraph",
    title: "Sovereign Seraph of the Sunspire",
    faction: "Solari",
    role: "Support · ranged",
    blurb: "Wings, a bell and a shield. Keeps the lane alive long past when it should be.",
    ranged: true,
    maxHp: 640,
    maxMana: 430,
    attackDamage: 52,
    abilityPower: 24,
    armor: 26,
    speed: 6.1,
    range: 8,
    attackInterval: 1.35,
    radius: 0.55,
    hpPerLevel: 88,
    manaPerLevel: 55,
    adPerLevel: 3.5,
    apPerLevel: 8,
    armorPerLevel: 4,
    color: 0xf3e6c8,
    accent: 0xffd76a,
    cloth: 0x6b5a33,
    abilities: {
      q: {
        slot: "q",
        name: "Seraphic Bolt",
        description:
          "A lance of citadel light that silences the first line it crosses for 1.4s.",
        kind: "line",
        cooldown: 5,
        mana: 40,
        damage: 60,
        ratio: 0.6,
        range: 11,
        width: 1.6,
        silence: 1.4,
      },
      w: {
        slot: "w",
        name: "Aegis of Dawn",
        description: "The citadel's aegis answers: a heavy personal shield.",
        kind: "shield",
        cooldown: 14,
        mana: 55,
        shield: 110,
        ratio: 0.7,
        duration: 4,
      },
      e: {
        slot: "e",
        name: "Sunspire Bell",
        description:
          "One ring of the bell closes your wounds and cleanses slows, roots and silence.",
        kind: "heal",
        cooldown: 10,
        mana: 50,
        heal: 90,
        ratio: 0.5,
        radius: 3,
        cleanse: true,
      },
      r: {
        slot: "r",
        name: "Sovereign Dawn",
        description:
          "Channel 1.4s; dawn breaks where you point, then binds the nearest enemy to you for 3.5s, burning and slowing them while it mends you.",
        kind: "ground",
        cooldown: 60,
        mana: 110,
        damage: 130,
        ratio: 0.8,
        heal: 80,
        radius: 5,
        range: 9,
        channel: 1.4,
        breakOnDamage: 0.1,
        brokenCooldown: 7,
        tether: { duration: 3.5, damagePerSecond: 26, range: 12, slow: 0.3 },
      },
    },
  },
  nightfall: {
    id: "nightfall",
    name: "The Nightfall King",
    title: "Crowned in the Umbral Choir",
    faction: "Umbri",
    role: "Assassin · melee",
    blurb: "A crowned assassin from the Umbral Choir. Steps out of the dark and back into it.",
    ranged: false,
    maxHp: 590,
    maxMana: 350,
    attackDamage: 66,
    abilityPower: 22,
    armor: 28,
    speed: 6.8,
    range: 2.9,
    attackInterval: 1,
    radius: 0.58,
    hpPerLevel: 82,
    manaPerLevel: 44,
    adPerLevel: 5,
    apPerLevel: 8,
    armorPerLevel: 4.5,
    color: 0x6d4bb5,
    accent: 0xc4a7ff,
    cloth: 0x1b1030,
    abilities: {
      q: {
        slot: "q",
        name: "Umbral Step",
        description:
          "Three short steps through the dark, cutting everything each hop passes through.",
        kind: "dash",
        cooldown: 8,
        mana: 45,
        damage: 60,
        ratio: 0.5,
        dash: 7,
        dashes: 3,
        width: 2,
      },
      w: {
        slot: "w",
        name: "Nightfall Veil",
        description: "The veil closes over you, drinking incoming damage.",
        kind: "shield",
        cooldown: 13,
        mana: 50,
        shield: 75,
        ratio: 0.5,
        duration: 3,
      },
      e: {
        slot: "e",
        name: "Soul Toll",
        description:
          "The choir roots everyone near you for 1.3s and finishes champions below 35% for 70% more damage.",
        kind: "nova",
        cooldown: 9,
        mana: 55,
        damage: 85,
        ratio: 0.6,
        radius: 3.8,
        root: 1.3,
        execute: { threshold: 0.35, bonus: 0.7 },
      },
      r: {
        slot: "r",
        name: "Crown of Dusk",
        description:
          "Channel 0.8s, then crown the ground in dusk, silencing every enemy caught in it for 1.5s.",
        kind: "ground",
        cooldown: 60,
        mana: 120,
        damage: 170,
        ratio: 0.9,
        radius: 4.5,
        range: 6,
        channel: 0.8,
        breakOnDamage: 0.14,
        brokenCooldown: 5,
        silence: 1.5,
      },
    },
  },
  "solari-legionnaire": {
    id: "solari-legionnaire",
    name: "Solari Legionnaire",
    title: "Shieldwall of the Fifth Road",
    faction: "Solari",
    role: "Tank · melee",
    blurb:
      "The wall that arrives, not the wall that waits. Holds a road, silences a caster and plants a standard in the middle of the fight.",
    ranged: false,
    maxHp: 760,
    maxMana: 250,
    attackDamage: 58,
    abilityPower: 20,
    armor: 34,
    speed: 6.3,
    range: 2.9,
    attackInterval: 1.1,
    radius: 0.64,
    hpPerLevel: 100,
    manaPerLevel: 38,
    adPerLevel: 4.5,
    apPerLevel: 7,
    armorPerLevel: 5,
    color: 0xd9b45a,
    accent: 0xffe6a3,
    cloth: 0x241d10,
    abilities: {
      q: {
        slot: "q",
        name: "Line of Shields",
        description:
          "Charge 5.5m behind a raised shield, silencing every champion struck for 1s.",
        kind: "dash",
        cooldown: 7,
        mana: 45,
        damage: 45,
        ratio: 0.4,
        dash: 5.5,
        width: 2.2,
        silence: 1,
      },
      w: {
        slot: "w",
        name: "Raise the Wall",
        description: "Plant the shield: a heavy personal guard for 4s.",
        kind: "shield",
        cooldown: 13,
        mana: 55,
        shield: 95,
        ratio: 0.7,
        duration: 4,
      },
      e: {
        slot: "e",
        name: "Standard Bearer",
        description:
          "Plant the standard: a ring of spears damages nearby enemies and quickens you by 35% for 3s.",
        kind: "nova",
        cooldown: 10,
        mana: 55,
        damage: 40,
        ratio: 0.5,
        radius: 4,
        haste: 0.35,
        duration: 3,
      },
      r: {
        slot: "r",
        name: "Oath of the Fifth",
        description:
          "Channel 1.0s, then the oath lands after 1.0s: a slowing field that keeps the road for 5s.",
        kind: "ground",
        cooldown: 60,
        mana: 115,
        damage: 150,
        ratio: 0.8,
        radius: 5,
        range: 7,
        channel: 1,
        delay: 1,
        breakOnDamage: 0.12,
        brokenCooldown: 6,
        slow: { amount: 0.4, duration: 3 },
        zone: { duration: 5, damagePerSecond: 12, slow: 0.3 },
      },
    },
  },
  "umbri-thrall": {
    id: "umbri-thrall",
    name: "Umbri Thrall",
    title: "Voice in the Choir",
    faction: "Umbri",
    role: "Mage · ranged",
    blurb:
      "A support-mage whose Rite is a held note: it wins fights by taking the enemy's answer away.",
    ranged: true,
    maxHp: 560,
    maxMana: 400,
    attackDamage: 48,
    abilityPower: 28,
    armor: 22,
    speed: 6.1,
    range: 8.2,
    attackInterval: 1.3,
    radius: 0.55,
    hpPerLevel: 76,
    manaPerLevel: 52,
    adPerLevel: 3,
    apPerLevel: 9.5,
    armorPerLevel: 3.5,
    color: 0x8b6bd6,
    accent: 0xc4a7ff,
    cloth: 0x1b1030,
    abilities: {
      q: {
        slot: "q",
        name: "Choir Bolt",
        description: "A sung note down the lane. Champions it crosses burn for 2.5s.",
        kind: "line",
        cooldown: 6,
        mana: 45,
        damage: 65,
        ratio: 0.6,
        range: 10,
        width: 1.7,
        dot: { duration: 2.5, damagePerSecond: 10 },
      },
      w: {
        slot: "w",
        name: "Hollow Veil",
        description: "A veil of borrowed voices drinks incoming damage for 2.5s.",
        kind: "shield",
        cooldown: 12,
        mana: 50,
        shield: 70,
        ratio: 0.5,
        duration: 2.5,
      },
      e: {
        slot: "e",
        name: "Kneel",
        description: "The choir drops a note; everyone near you kneels, rooted for 1.2s.",
        kind: "nova",
        cooldown: 9,
        mana: 55,
        damage: 55,
        ratio: 0.55,
        radius: 4,
        root: 1.2,
      },
      r: {
        slot: "r",
        name: "The Long Litany",
        description:
          "Channel 1.4s, then hold the note for 1.5s: a beam that burns and silences everything it crosses.",
        kind: "beam",
        cooldown: 60,
        mana: 125,
        ratio: 0.4,
        range: 12,
        width: 1.8,
        channel: 1.4,
        breakOnDamage: 0.1,
        brokenCooldown: 7,
        beam: { duration: 1.5, damagePerSecond: 55, width: 1.8, range: 12, silence: 1.8 },
      },
    },
  },
  "gilded-pegasus": {
    id: "gilded-pegasus",
    name: "Gilded Pegasus",
    title: "Herald of the High Road",
    faction: "Solari",
    role: "Enchanter · ranged",
    blurb:
      "The one Entity that can mend a lane from range. Its Rite plants a patch of high summer that allies fight from.",
    ranged: true,
    maxHp: 600,
    maxMana: 420,
    attackDamage: 46,
    abilityPower: 26,
    armor: 24,
    speed: 6.4,
    range: 8.5,
    attackInterval: 1.25,
    radius: 0.6,
    hpPerLevel: 82,
    manaPerLevel: 54,
    adPerLevel: 3.2,
    apPerLevel: 8.5,
    armorPerLevel: 3.8,
    color: 0xf5dfa0,
    accent: 0xfff0bf,
    cloth: 0x3d3218,
    abilities: {
      q: {
        slot: "q",
        name: "Gilded Lance",
        description: "A lance of gold light down the high road, 11m of reach.",
        kind: "line",
        cooldown: 5,
        mana: 40,
        damage: 55,
        ratio: 0.6,
        range: 11,
        width: 1.6,
      },
      w: {
        slot: "w",
        name: "High Road",
        description: "Take the high road: +45% movement speed for 3s.",
        kind: "haste",
        cooldown: 11,
        mana: 45,
        duration: 3,
        haste: 0.45,
        radius: 2.4,
      },
      e: {
        slot: "e",
        name: "Dawn Chorus",
        description: "The chorus closes your wounds and cleanses slows, roots and silence.",
        kind: "heal",
        cooldown: 10,
        mana: 55,
        heal: 85,
        ratio: 0.6,
        radius: 3,
        cleanse: true,
      },
      r: {
        slot: "r",
        name: "The Gilded Ascent",
        description:
          "Channel 1.2s, then plant high summer for 4s: allies inside are healed and hastened, and the first breath heals 90.",
        kind: "ground",
        cooldown: 65,
        mana: 130,
        damage: 0,
        heal: 90,
        ratio: 0.7,
        radius: 4.5,
        range: 8,
        channel: 1.2,
        breakOnDamage: 0.1,
        brokenCooldown: 7,
        ward: { duration: 4, healPerSecond: 25, haste: 0.2 },
      },
    },
  },
  "void-stalker": {
    id: "void-stalker",
    name: "Void Stalker",
    title: "The Quiet Between",
    faction: "Aether",
    role: "Assassin · melee",
    blurb:
      "The quiet between two sounds. Folds twice, steps out of the world, and finishes what is already bleeding.",
    ranged: false,
    maxHp: 580,
    maxMana: 330,
    attackDamage: 68,
    abilityPower: 20,
    armor: 24,
    speed: 6.9,
    range: 2.8,
    attackInterval: 1,
    radius: 0.58,
    hpPerLevel: 80,
    manaPerLevel: 42,
    adPerLevel: 5,
    apPerLevel: 7.5,
    armorPerLevel: 4,
    color: 0x4fd1c5,
    accent: 0x9ff5ee,
    cloth: 0x0d1f24,
    abilities: {
      q: {
        slot: "q",
        name: "Fold",
        description: "Two short folds through the quiet, cutting everything both hops cross.",
        kind: "dash",
        cooldown: 8,
        mana: 45,
        damage: 55,
        ratio: 0.5,
        dash: 7,
        dashes: 2,
        width: 2,
      },
      w: {
        slot: "w",
        name: "Null Step",
        description:
          "Step out of the world and back in 6.5m away. Instant: the Flash that answers a Rite already falling.",
        kind: "blink",
        cooldown: 10,
        mana: 40,
        range: 6.5,
      },
      e: {
        slot: "e",
        name: "Sever",
        description:
          "A cone of nothing. Champions below 35% health take 60% more.",
        kind: "cone",
        cooldown: 9,
        mana: 55,
        damage: 75,
        ratio: 0.6,
        range: 6,
        halfAngle: 0.7,
        execute: { threshold: 0.35, bonus: 0.6 },
      },
      r: {
        slot: "r",
        name: "The Quiet",
        description:
          "Channel 0.9s, then the quiet lands: heavy damage and 1.5s of silence in a 4m ring.",
        kind: "ground",
        cooldown: 55,
        mana: 110,
        damage: 160,
        ratio: 0.85,
        radius: 4,
        range: 6,
        channel: 0.9,
        breakOnDamage: 0.14,
        brokenCooldown: 5,
        silence: 1.5,
      },
    },
  },
};

export const ENTITY_LIST: EntityId[] = [
  "vanguard",
  "courier",
  "seraph",
  "nightfall",
  "solari-legionnaire",
  "umbri-thrall",
  "gilded-pegasus",
  "void-stalker",
];

/**
 * Per-Entity spell dressing. The kit mechanics stay shared, but the lane reads
 * each caster differently: a dawn spear, an ember arc, a citadel beam and an
 * umbral spark, each with its own blast tint.
 */
export const ENTITY_FX: Record<
  EntityId,
  { tint: number; trail: "bolt" | "spark" | "beam" | "arc"; dash: "line" | "slash" }
> = {
  vanguard: { tint: 0xffd27a, trail: "bolt", dash: "slash" },
  courier: { tint: 0xff7a3d, trail: "arc", dash: "line" },
  seraph: { tint: 0xfff0bf, trail: "beam", dash: "line" },
  nightfall: { tint: 0xb07cff, trail: "spark", dash: "slash" },
  "solari-legionnaire": { tint: 0xffd98a, trail: "bolt", dash: "slash" },
  "umbri-thrall": { tint: 0xb07cff, trail: "spark", dash: "line" },
  "gilded-pegasus": { tint: 0xffe6a8, trail: "beam", dash: "line" },
  "void-stalker": { tint: 0x7fe6ff, trail: "arc", dash: "slash" },
};

export const ABILITY_SLOTS: AbilitySlot[] = ["q", "w", "e", "r"];

/**
 * Twenty-five level points buy twenty-five ranks: all three Flashes reach 6
 * (18 points) and the Rite reaches 7 (7 points).
 */
export const MAX_RANK: Record<AbilitySlot, number> = { q: 6, w: 6, e: 6, r: 7 };

/** Minimum Entity level for each rank of a Rite. */
export const ULT_GATE = [6, 9, 12, 15, 18, 21, 23];

/** Rank 0 does nothing; rank 1 is the listed power, rank 2 is 40 % stronger. */
export function rankPower(rank: number): number {
  return rank <= 0 ? 0 : 0.6 + 0.4 * rank;
}

/** Every rank after the first trims recharge time by this share. */
export const RANK_COOLDOWN_STEP = 0.06;

export function abilityCooldown(ability: Ability, rank: number): number {
  const safe = Math.max(1, Math.min(MAX_RANK[ability.slot], rank));
  return Math.max(1, ability.cooldown * (1 - RANK_COOLDOWN_STEP * (safe - 1)));
}

export interface AbilityNumbers {
  damage: number;
  shield: number;
  heal: number;
  /** Per-second damage of a held beam, rank and AP folded in. */
  beamDamage: number;
  /** Per-second healing of a friendly ward. */
  wardHeal: number;
  cooldown: number;
  radius: number;
  range: number;
}

/** Real numbers for a tooltip: rank power already folded in, AP included. */
export function abilityNumbers(
  ability: Ability,
  rank: number,
  abilityPower = 0,
): AbilityNumbers {
  const safe = Math.max(1, Math.min(MAX_RANK[ability.slot], rank));
  const power = rankPower(safe);
  const scale = (base = 0) => Math.round((base + (ability.ratio ?? 0) * abilityPower) * power);
  return {
    damage: scale(ability.damage),
    shield: scale(ability.shield),
    heal: scale(ability.heal),
    beamDamage: scale(ability.beam?.damagePerSecond),
    wardHeal: scale(ability.ward?.healPerSecond),
    cooldown: abilityCooldown(ability, safe),
    radius: ability.radius ?? 0,
    range: ability.range ?? ability.dash ?? 0,
  };
}

export function canLearnRank(slot: AbilitySlot, rank: number, level: number): boolean {
  if (rank >= MAX_RANK[slot]) return false;
  if (slot === "r") return level >= (ULT_GATE[rank] ?? 99);
  return true;
}
