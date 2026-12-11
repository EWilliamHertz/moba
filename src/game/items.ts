import type { EntityId, Faction } from "./entities";

export type ShopItemId =
  | "health_potion"
  | "mana_potion"
  | "mirrorgate"
  | "radiant_shield"
  | "emberwing_plume"
  | "sunspire_signet"
  | "graveglass_shard"
  | "bastion_greaves"
  | "glimmer_magnet_crown"
  | "green_ledger_tithe"
  | "mirrorgate_prism"
  | "radiant_aegis"
  | "emberwing_pyre"
  | "sunspire_zenith"
  | "graveglass_requiem"
  | "bastion_colossus"
  | "glimmer_diadem"
  | "crown_of_noon"
  | "shadow_cloak"
  | "crypt_lantern"
  | "void_prism"
  | "chronocore_prism"
  | "astrolabe_of_the_conclave"
  | "mirror_shield"
  | "ironwood_armor"
  | "glimmer_orchard"
  | "dawnforge_blade"
  | "sunwheel_buckler"
  | "censer_of_noon"
  | "legion_standard"
  | "emberglass_lens"
  | "gilded_sabatons"
  | "duskveil_dagger"
  | "grave_choir_bell"
  | "nightshade_veil"
  | "tribute_of_ash"
  | "hollow_rosary"
  | "whisperfang"
  | "rootdeep_maul"
  | "weavebark_cuirass"
  | "ledger_of_seeds"
  | "orchard_warden_charm"
  | "greenroot_poultice"
  | "harvest_sickle"
  | "prismatic_edge"
  | "mirrorglass_plate"
  | "refraction_orb"
  | "gatekey_fragment"
  | "star_chart_etching"
  | "nullpoint_gauntlet"
  | "dawnforge_glaive"
  | "sunwheel_aegis"
  | "censer_of_the_zenith"
  | "aurum_standard"
  | "emberglass_sunflare"
  | "gilded_thundersteps"
  | "duskveil_reaver"
  | "grave_choir_dirge"
  | "nightshade_shroud"
  | "tribute_of_the_last_light"
  | "hollow_litany"
  | "whisperfang_silence"
  | "rootdeep_colossus"
  | "weavebark_bulwark"
  | "ledger_of_the_long_harvest"
  | "orchard_warden_sigil"
  | "greenroot_heartwood"
  | "harvest_reaper"
  | "prismatic_rend"
  | "mirrorglass_panoply"
  | "refraction_orb_eternal"
  | "gatekey_of_the_ninth"
  | "conclave_starchart"
  | "nullpoint_breaker";

export type ShopCategory = "Weapon" | "Armor" | "Relic" | "Treasure";

/**
 * What an item actually does to a Champion. Every field is additive, so a
 * tier-two item can be applied as `effects(tier2) - effects(tier1)` when it
 * grows out of an item the player already owns.
 */
export interface ItemEffects {
  ad?: number;
  ap?: number;
  hp?: number;
  armor?: number;
  speed?: number;
  mana?: number;
  /** Fraction of attack interval removed, e.g. 0.1 = +11 % attack speed. */
  attackSpeed?: number;
  burn?: number;
  execute?: number;
  executeBonus?: number;
  goldBonus?: number;
  /** Extra personal gold per second, paid for the rest of the match. */
  goldPerSec?: number;
  /** Chance 0..1 for a basic attack to crit; two items cap at 60 %. */
  critChance?: number;
  /** Extra damage multiplier on a crit, e.g. 0.25 turns ×1.5 into ×1.75. */
  critMultiplier?: number;
}

export interface ShopItem {
  id: ShopItemId;
  name: string;
  subtitle: string;
  description: string;
  category: ShopCategory;
  /** Short stat chips shown on the shop row. */
  stats: string[];
  cost: number;
  /** AWK card number used by the shared GlimmerFall art store. */
  artCode: string;
  /** Local painted icon; falls back to the AWK card art when absent. */
  icon?: string;
  faction: Faction;
  accent: string;
  tier: 1 | 2;
  /** Total stats of the item while owned. */
  effects: ItemEffects;
  /** Tier-two items are bought on top of a tier-one item they replace. */
  upgradesFrom?: ShopItemId;
  /**
   * A recipe with more than one ingredient. Every component is consumed and
   * the item only charges its own price, so two foundations can become one
   * ascension without a second slot.
   */
  components?: ShopItemId[];
  /**
   * A one-shot draught: buying it restores the listed pools immediately and
   * it never enters an item slot. Kept out of SHOP_ITEMS so the armory grid,
   * counts and recommendations only ever list permanent gear.
   */
  consumable?: { hp?: number; mana?: number };
}

export const SHOP_ITEM_LIMIT = 6;

/**
 * Seven foundations and seven ascensions. A tier-two item takes the slot of
 * the item it grows out of and only charges the upgrade price, so the armory
 * stays six slots wide while still offering a build path.
 */
export const SHOP_ITEMS: ShopItem[] = [
  {
    id: "mirrorgate",
    name: "Mirrorgate",
    subtitle: "Twin-Stream Refraction",
    description: "Twin streams of dawnlight. +30 attack damage and +10% attack speed.",
    category: "Weapon",
    stats: ["+30 AD", "+10% AS"],
    cost: 900,
    artCode: "089",
    icon: "/images/items/mirrorgate.webp",
    faction: "Aether",
    accent: "#60a5fa",
    tier: 1,
    effects: { ad: 30, attackSpeed: 0.1 },
  },
  {
    id: "radiant_shield",
    name: "Radiant Shield",
    subtitle: "Orbiting Dawn Aegis",
    description: "A sanctified bulwark. +250 max health, +15 armor, and a full heal on purchase.",
    category: "Armor",
    stats: ["+250 HP", "+15 armor"],
    cost: 750,
    artCode: "006",
    icon: "/images/items/radiant_shield.webp",
    faction: "Solari",
    accent: "#f5b942",
    tier: 1,
    effects: { hp: 250, armor: 15 },
  },
  {
    id: "emberwing_plume",
    name: "Emberwing Plume",
    subtitle: "Solar Pinion",
    description: "Solar fire clings to your strikes. +20 ability power, +0.4 move speed, +18 burn damage.",
    category: "Relic",
    stats: ["+20 AP", "+18 burn", "+0.4 speed"],
    cost: 800,
    artCode: "011",
    icon: "/images/items/emberwing_plume.webp",
    faction: "Solari",
    accent: "#fb923c",
    tier: 1,
    effects: { ap: 20, speed: 0.4, burn: 18 },
  },
  {
    id: "sunspire_signet",
    name: "Sunspire Signet",
    subtitle: "Zenith Smite",
    description: "The Sunspire answers. +35 ability power and +120 max mana.",
    category: "Relic",
    stats: ["+35 AP", "+120 mana"],
    cost: 950,
    artCode: "001",
    icon: "/images/items/sunspire_signet.webp",
    faction: "Solari",
    accent: "#f59e0b",
    tier: 1,
    effects: { ap: 35, mana: 120 },
  },
  {
    id: "graveglass_shard",
    name: "Graveglass Shard",
    subtitle: "Shattered Reflection",
    description: "Finish what the glass finds. +40 attack damage; +25% damage to targets below 30% health.",
    category: "Weapon",
    stats: ["+40 AD", "execute"],
    cost: 1100,
    artCode: "030",
    icon: "/images/items/graveglass_shard.webp",
    faction: "Umbri",
    accent: "#d8b4fe",
    tier: 1,
    effects: { ad: 40, execute: 0.3, executeBonus: 0.25 },
  },
  {
    id: "bastion_greaves",
    name: "Bastion Greaves",
    subtitle: "Thunderstep Stride",
    description: "Hold the road. +0.8 move speed, +20 armor, and +100 max health.",
    category: "Armor",
    stats: ["+0.8 speed", "+20 armor", "+100 HP"],
    cost: 650,
    artCode: "013",
    icon: "/images/items/bastion_greaves.webp",
    faction: "Solari",
    accent: "#fbbf24",
    tier: 1,
    effects: { speed: 0.8, armor: 20, hp: 100 },
  },
  {
    id: "glimmer_magnet_crown",
    name: "Glimmer Magnet Crown",
    subtitle: "Sovereign Hoard",
    description:
      "Every kill feeds the crown, and the hoard feeds itself: +20% kill gold, +0.3 gold per second and +0.3 move speed.",
    category: "Treasure",
    stats: ["+20% kill gold", "+0.3 g/s", "+0.3 speed"],
    cost: 700,
    artCode: "050",
    icon: "/images/items/glimmer_magnet_crown.webp",
    faction: "Terra",
    accent: "#fcd34d",
    tier: 1,
    effects: { goldBonus: 0.2, speed: 0.3, goldPerSec: 0.3 },
  },
  {
    id: "green_ledger_tithe",
    name: "Green Ledger Tithe",
    subtitle: "A Share of the Living Harvest",
    description:
      "The Green Ledger pays those who tend it. +0.6 gold per second and +80 max health.",
    category: "Treasure",
    stats: ["+0.6 gold/sec", "+80 HP"],
    cost: 550,
    artCode: "055",
    icon: "/images/items/green_ledger_tithe.webp",
    faction: "Terra",
    accent: "#34d399",
    tier: 1,
    effects: { goldPerSec: 0.6, hp: 80 },
  },

  {
    id: "crown_of_noon",
    name: "Crown of Noon",
    subtitle: "The Sun Held Still",
    description:
      "A circlet that keeps one hour of daylight for itself: +0.5 gold per second, +0.3 move speed and +100 max health.",
    category: "Treasure",
    stats: ["+0.5 g/s", "+0.3 speed", "+100 HP"],
    cost: 800,
    artCode: "022",
    icon: "/images/items/crown_of_noon.webp",
    faction: "Solari",
    accent: "#fbbf24",
    tier: 1,
    effects: { goldPerSec: 0.5, speed: 0.3, hp: 100 },
  },
  {
    id: "shadow_cloak",
    name: "Shadow Cloak",
    subtitle: "Woven From the Hour After",
    description: "Dusk cut into cloth: +0.35 move speed, +12 armor and +120 max health.",
    category: "Armor",
    stats: ["+0.35 speed", "+12 armor", "+120 HP"],
    cost: 750,
    artCode: "031",
    icon: "/images/items/shadow_cloak.webp",
    faction: "Umbri",
    accent: "#a855f7",
    tier: 1,
    effects: { speed: 0.35, armor: 12, hp: 120 },
  },
  {
    id: "crypt_lantern",
    name: "Crypt Lantern",
    subtitle: "Light for the Unburied",
    description: "It burns without oil. +22 ability power, +14 burn damage and +80 max mana.",
    category: "Relic",
    stats: ["+22 AP", "+14 burn", "+80 mana"],
    cost: 700,
    artCode: "043",
    icon: "/images/items/crypt_lantern.webp",
    faction: "Umbri",
    accent: "#c084fc",
    tier: 1,
    effects: { ap: 22, burn: 14, mana: 80 },
  },
  {
    id: "void_prism",
    name: "Void Prism",
    subtitle: "A Glass Full of Nothing",
    description: "Look through it and the world loses an edge: +30 ability power and +100 max mana.",
    category: "Relic",
    stats: ["+30 AP", "+100 mana"],
    cost: 800,
    artCode: "194",
    icon: "/images/items/void_prism.webp",
    faction: "Aether",
    accent: "#818cf8",
    tier: 1,
    effects: { ap: 30, mana: 100 },
  },
  {
    id: "chronocore_prism",
    name: "Chronocore Prism",
    subtitle: "A Second, Held",
    description: "The Conclave's clockwork seed: +0.45 gold per second and +0.25 move speed.",
    category: "Treasure",
    stats: ["+0.45 g/s", "+0.25 speed"],
    cost: 750,
    artCode: "273",
    icon: "/images/items/chronocore_prism.webp",
    faction: "Aether",
    accent: "#38bdf8",
    tier: 1,
    effects: { goldPerSec: 0.45, speed: 0.25 },
  },
  {
    id: "astrolabe_of_the_conclave",
    name: "Astrolabe of the Conclave",
    subtitle: "Read the Fracture Lines",
    description:
      "A brass sky that turns by itself: +26 ability power, +90 max mana and +0.2 move speed.",
    category: "Relic",
    stats: ["+26 AP", "+90 mana", "+0.2 speed"],
    cost: 850,
    artCode: "305",
    icon: "/images/items/astrolabe_of_the_conclave.webp",
    faction: "Aether",
    accent: "#93c5fd",
    tier: 1,
    effects: { ap: 26, mana: 90, speed: 0.2 },
  },
  {
    id: "mirror_shield",
    name: "Mirror Shield",
    subtitle: "Every Blow Comes Back",
    description: "Polished to a fault: +220 max health and +18 armor.",
    category: "Armor",
    stats: ["+220 HP", "+18 armor"],
    cost: 750,
    artCode: "308",
    icon: "/images/items/mirror_shield.webp",
    faction: "Aether",
    accent: "#7dd3fc",
    tier: 1,
    effects: { hp: 220, armor: 18 },
  },
  {
    id: "ironwood_armor",
    name: "Ironwood Armor",
    subtitle: "Grown, Not Forged",
    description: "Rootdeep ironwood, still remembering the tree: +280 max health and +10 armor.",
    category: "Armor",
    stats: ["+280 HP", "+10 armor"],
    cost: 700,
    artCode: "056",
    icon: "/images/items/ironwood_armor.webp",
    faction: "Terra",
    accent: "#34d399",
    tier: 1,
    effects: { hp: 280, armor: 10 },
  },
  {
    id: "glimmer_orchard",
    name: "Glimmer Orchard",
    subtitle: "Fruit That Pays Interest",
    description: "A pocket orchard tended by the Green Ledger: +0.55 gold per second and +80 max health.",
    category: "Treasure",
    stats: ["+0.55 g/s", "+80 HP"],
    cost: 650,
    artCode: "066",
    icon: "/images/items/glimmer_orchard.webp",
    faction: "Terra",
    accent: "#4ade80",
    tier: 1,
    effects: { goldPerSec: 0.55, hp: 80 },
  },

  {
    id: "dawnforge_blade",
    name: "Dawnforge Blade",
    subtitle: "Edge of the First Forge",
    description: "Quenched at sunrise and never cooled: +32 attack damage and +8% attack speed.",
    category: "Weapon",
    stats: ["+32 AD", "+8% AS"],
    cost: 850,
    artCode: "120",
    icon: "/images/items/dawnforge_blade.webp",
    faction: "Solari",
    accent: "#f5b942",
    tier: 1,
    effects: { ad: 32, attackSpeed: 0.08 },
  },
  {
    id: "sunwheel_buckler",
    name: "Sunwheel Buckler",
    subtitle: "Circling Dawn",
    description: "A small shield that turns like a day: +200 max health and +18 armor.",
    category: "Armor",
    stats: ["+200 HP", "+18 armor"],
    cost: 700,
    artCode: "121",
    icon: "/images/items/sunwheel_buckler.webp",
    faction: "Solari",
    accent: "#fcd34d",
    tier: 1,
    effects: { hp: 200, armor: 18 },
  },
  {
    id: "censer_of_noon",
    name: "Censer of Noon",
    subtitle: "Smoke at High Sun",
    description: "The incense never burns down: +28 ability power and +0.35 move speed.",
    category: "Relic",
    stats: ["+28 AP", "+0.35 speed"],
    cost: 800,
    artCode: "122",
    icon: "/images/items/censer_of_noon.webp",
    faction: "Solari",
    accent: "#fbbf24",
    tier: 1,
    effects: { ap: 28, speed: 0.35 },
  },
  {
    id: "legion_standard",
    name: "Legion Standard",
    subtitle: "The Legion's Share",
    description: "Plant it and the ranks get paid: +15% kill gold and +90 max health.",
    category: "Treasure",
    stats: ["+15% kill gold", "+90 HP"],
    cost: 650,
    artCode: "123",
    icon: "/images/items/legion_standard.webp",
    faction: "Solari",
    accent: "#fde68a",
    tier: 1,
    effects: { goldBonus: 0.15, hp: 90 },
  },
  {
    id: "emberglass_lens",
    name: "Emberglass Lens",
    subtitle: "Focused Dawnfire",
    description: "Sunlight gathered to a point: +15 ability power and +12 burn damage.",
    category: "Relic",
    stats: ["+15 AP", "+12 burn"],
    cost: 750,
    artCode: "124",
    icon: "/images/items/emberglass_lens.webp",
    faction: "Solari",
    accent: "#fb923c",
    tier: 1,
    effects: { ap: 15, burn: 12 },
  },
  {
    id: "gilded_sabatons",
    name: "Gilded Sabatons",
    subtitle: "Walk the Procession",
    description: "Gold-plated and made for long roads: +0.6 move speed and +12 armor.",
    category: "Armor",
    stats: ["+0.6 speed", "+12 armor"],
    cost: 600,
    artCode: "125",
    icon: "/images/items/gilded_sabatons.webp",
    faction: "Solari",
    accent: "#facc15",
    tier: 1,
    effects: { speed: 0.6, armor: 12 },
  },

  {
    id: "duskveil_dagger",
    name: "Duskveil Dagger",
    subtitle: "First Cut After Dusk",
    description:
      "Short, quiet, and always first: +34 attack damage, +0.25 move speed and a 15% chance to crit.",
    category: "Weapon",
    stats: ["+34 AD", "+0.25 speed", "15% crit"],
    cost: 800,
    artCode: "132",
    icon: "/images/items/duskveil_dagger.webp",
    faction: "Umbri",
    accent: "#a855f7",
    tier: 1,
    effects: { ad: 34, speed: 0.25, critChance: 0.15 },
  },
  {
    id: "grave_choir_bell",
    name: "Grave Choir Bell",
    subtitle: "A Note Held Too Long",
    description: "One strike and the choir answers: +25 ability power and +14 burn damage.",
    category: "Relic",
    stats: ["+25 AP", "+14 burn"],
    cost: 750,
    artCode: "133",
    icon: "/images/items/grave_choir_bell.webp",
    faction: "Umbri",
    accent: "#c084fc",
    tier: 1,
    effects: { ap: 25, burn: 14 },
  },
  {
    id: "nightshade_veil",
    name: "Nightshade Veil",
    subtitle: "Woven From Dusk",
    description: "Thin enough to see through, thick enough to stop a blade: +180 max health and +16 armor.",
    category: "Armor",
    stats: ["+180 HP", "+16 armor"],
    cost: 700,
    artCode: "134",
    icon: "/images/items/nightshade_veil.webp",
    faction: "Umbri",
    accent: "#a78bfa",
    tier: 1,
    effects: { hp: 180, armor: 16 },
  },
  {
    id: "tribute_of_ash",
    name: "Tribute of Ash",
    subtitle: "Paid in Cinders",
    description: "The Duskveil takes its cut and passes a little back: +0.45 gold per second and +18 ability power.",
    category: "Treasure",
    stats: ["+0.45 g/s", "+18 AP"],
    cost: 650,
    artCode: "135",
    icon: "/images/items/tribute_of_ash.webp",
    faction: "Umbri",
    accent: "#d8b4fe",
    tier: 1,
    effects: { goldPerSec: 0.45, ap: 18 },
  },
  {
    id: "hollow_rosary",
    name: "Hollow Rosary",
    subtitle: "Prayers Without a God",
    description: "Every bead is an empty name: +120 max mana and +20 ability power.",
    category: "Relic",
    stats: ["+20 AP", "+120 mana"],
    cost: 700,
    artCode: "136",
    icon: "/images/items/hollow_rosary.webp",
    faction: "Umbri",
    accent: "#e9d5ff",
    tier: 1,
    effects: { ap: 20, mana: 120 },
  },
  {
    id: "whisperfang",
    name: "Whisperfang",
    subtitle: "Quiet, Then Sharp",
    description: "You hear it after it lands: +28 attack damage and +12% attack speed.",
    category: "Weapon",
    stats: ["+28 AD", "+12% AS"],
    cost: 900,
    artCode: "137",
    icon: "/images/items/whisperfang.webp",
    faction: "Umbri",
    accent: "#c4b5fd",
    tier: 1,
    effects: { ad: 28, attackSpeed: 0.12 },
  },

  {
    id: "rootdeep_maul",
    name: "Rootdeep Maul",
    subtitle: "Uprooted Mountain",
    description: "A root the size of a gate, swung: +36 attack damage and +60 max health.",
    category: "Weapon",
    stats: ["+36 AD", "+60 HP"],
    cost: 850,
    artCode: "144",
    icon: "/images/items/rootdeep_maul.webp",
    faction: "Terra",
    accent: "#34d399",
    tier: 1,
    effects: { ad: 36, hp: 60 },
  },
  {
    id: "weavebark_cuirass",
    name: "Weavebark Cuirass",
    subtitle: "Bark Bound Tight",
    description: "Living bark, woven while it still grows: +260 max health and +14 armor.",
    category: "Armor",
    stats: ["+260 HP", "+14 armor"],
    cost: 750,
    artCode: "145",
    icon: "/images/items/weavebark_cuirass.webp",
    faction: "Terra",
    accent: "#4ade80",
    tier: 1,
    effects: { hp: 260, armor: 14 },
  },
  {
    id: "ledger_of_seeds",
    name: "Ledger of Seeds",
    subtitle: "Interest in Green",
    description: "Every seed logged, every row repaid: +0.4 gold per second and +70 max health.",
    category: "Treasure",
    stats: ["+0.4 g/s", "+70 HP"],
    cost: 600,
    artCode: "146",
    icon: "/images/items/ledger_of_seeds.webp",
    faction: "Terra",
    accent: "#86efac",
    tier: 1,
    effects: { goldPerSec: 0.4, hp: 70 },
  },
  {
    id: "orchard_warden_charm",
    name: "Orchard Warden Charm",
    subtitle: "Keeper of the Rows",
    description: "The Warden's mark, cut into fruitwood: +22 ability power and +90 max mana.",
    category: "Relic",
    stats: ["+22 AP", "+90 mana"],
    cost: 700,
    artCode: "147",
    icon: "/images/items/orchard_warden_charm.webp",
    faction: "Terra",
    accent: "#6ee7b7",
    tier: 1,
    effects: { ap: 22, mana: 90 },
  },
  {
    id: "greenroot_poultice",
    name: "Greenroot Poultice",
    subtitle: "Living Salve",
    description: "It closes the wound and keeps walking: +220 max health and +0.3 move speed.",
    category: "Armor",
    stats: ["+220 HP", "+0.3 speed"],
    cost: 650,
    artCode: "148",
    icon: "/images/items/greenroot_poultice.webp",
    faction: "Terra",
    accent: "#34d399",
    tier: 1,
    effects: { hp: 220, speed: 0.3 },
  },
  {
    id: "harvest_sickle",
    name: "Harvest Sickle",
    subtitle: "Cut Only What Grows",
    description: "A farmer's tool that never learned to stop: +26 attack damage, +10% attack speed and +0.2 move speed.",
    category: "Weapon",
    stats: ["+26 AD", "+10% AS", "+0.2 speed"],
    cost: 800,
    artCode: "149",
    icon: "/images/items/harvest_sickle.webp",
    faction: "Terra",
    accent: "#a3e635",
    tier: 1,
    effects: { ad: 26, attackSpeed: 0.1, speed: 0.2 },
  },

  {
    id: "prismatic_edge",
    name: "Prismatic Edge",
    subtitle: "Cut Along the Angle",
    description:
      "A blade with too many edges to count: +30 attack damage, +10% attack speed and a 10% chance to crit.",
    category: "Weapon",
    stats: ["+30 AD", "+10% AS", "10% crit"],
    cost: 850,
    artCode: "160",
    icon: "/images/items/prismatic_edge.webp",
    faction: "Aether",
    accent: "#60a5fa",
    tier: 1,
    effects: { ad: 30, attackSpeed: 0.1, critChance: 0.1 },
  },
  {
    id: "mirrorglass_plate",
    name: "Mirrorglass Plate",
    subtitle: "A Wall That Reflects",
    description: "You see yourself coming: +200 max health and +20 armor.",
    category: "Armor",
    stats: ["+200 HP", "+20 armor"],
    cost: 750,
    artCode: "161",
    icon: "/images/items/mirrorglass_plate.webp",
    faction: "Aether",
    accent: "#93c5fd",
    tier: 1,
    effects: { hp: 200, armor: 20 },
  },
  {
    id: "refraction_orb",
    name: "Refraction Orb",
    subtitle: "One Light, Many Answers",
    description: "Ask it a question and it splits: +30 ability power and +90 max mana.",
    category: "Relic",
    stats: ["+30 AP", "+90 mana"],
    cost: 800,
    artCode: "162",
    icon: "/images/items/refraction_orb.webp",
    faction: "Aether",
    accent: "#7dd3fc",
    tier: 1,
    effects: { ap: 30, mana: 90 },
  },
  {
    id: "gatekey_fragment",
    name: "Gatekey Fragment",
    subtitle: "The Gate Owes You",
    description: "A piece of a key to a door that is still open: +0.35 gold per second and +0.25 move speed.",
    category: "Treasure",
    stats: ["+0.35 g/s", "+0.25 speed"],
    cost: 600,
    artCode: "163",
    icon: "/images/items/gatekey_fragment.webp",
    faction: "Aether",
    accent: "#38bdf8",
    tier: 1,
    effects: { goldPerSec: 0.35, speed: 0.25 },
  },
  {
    id: "star_chart_etching",
    name: "Star Chart Etching",
    subtitle: "A Copy of a Sky",
    description: "Someone drew the constellations from memory: +24 ability power and +0.3 move speed.",
    category: "Relic",
    stats: ["+24 AP", "+0.3 speed"],
    cost: 700,
    artCode: "164",
    icon: "/images/items/star_chart_etching.webp",
    faction: "Aether",
    accent: "#bfdbfe",
    tier: 1,
    effects: { ap: 24, speed: 0.3 },
  },
  {
    id: "nullpoint_gauntlet",
    name: "Nullpoint Gauntlet",
    subtitle: "Grip the Absence",
    description: "A hand that holds the space where magic should be: +32 attack damage and +60 max mana.",
    category: "Weapon",
    stats: ["+32 AD", "+60 mana"],
    cost: 800,
    artCode: "165",
    icon: "/images/items/nullpoint_gauntlet.webp",
    faction: "Aether",
    accent: "#818cf8",
    tier: 1,
    effects: { ad: 32, mana: 60 },
  },

  {
    id: "mirrorgate_prism",
    name: "Mirrorgate Prism",
    subtitle: "Six-Fold Refraction",
    description: "The gate opens wider. Grows from Mirrorgate: +45 attack damage and +15% attack speed.",
    category: "Weapon",
    stats: ["+45 AD", "+15% AS"],
    cost: 950,
    artCode: "089",
    icon: "/images/items/mirrorgate_prism.webp",
    faction: "Aether",
    accent: "#93c5fd",
    tier: 2,
    upgradesFrom: "mirrorgate",
    effects: { ad: 45, attackSpeed: 0.15 },
  },
  {
    id: "radiant_aegis",
    name: "Radiant Aegis",
    subtitle: "Sunwheel Bulwark",
    description: "A wall of standing dawn. Grows from Radiant Shield: +400 max health and +30 armor.",
    category: "Armor",
    stats: ["+400 HP", "+30 armor"],
    cost: 850,
    artCode: "006",
    icon: "/images/items/radiant_aegis.webp",
    faction: "Solari",
    accent: "#fcd34d",
    tier: 2,
    upgradesFrom: "radiant_shield",
    effects: { hp: 400, armor: 30 },
  },
  {
    id: "emberwing_pyre",
    name: "Emberwing Pyre",
    subtitle: "The Whole Wing Burns",
    description: "One feather becomes a bonfire. Grows from Emberwing Plume: +35 AP, +0.6 speed, +35 burn.",
    category: "Relic",
    stats: ["+35 AP", "+35 burn", "+0.6 speed"],
    cost: 900,
    artCode: "011",
    icon: "/images/items/emberwing_pyre.webp",
    faction: "Solari",
    accent: "#fdba74",
    tier: 2,
    upgradesFrom: "emberwing_plume",
    effects: { ap: 35, speed: 0.6, burn: 35 },
  },
  {
    id: "sunspire_zenith",
    name: "Sunspire Zenith",
    subtitle: "The Sun at Noon",
    description: "The spire reaches its height. Grows from Sunspire Signet: +55 AP and +250 mana.",
    category: "Relic",
    stats: ["+55 AP", "+250 mana"],
    cost: 1000,
    artCode: "001",
    icon: "/images/items/sunspire_zenith.webp",
    faction: "Solari",
    accent: "#fbbf24",
    tier: 2,
    upgradesFrom: "sunspire_signet",
    effects: { ap: 55, mana: 250 },
  },
  {
    id: "graveglass_requiem",
    name: "Graveglass Requiem",
    subtitle: "The Choir Finishes It",
    description:
      "The shard sings the last note. Grows from Graveglass Shard: +65 AD, execute below 40% for +35%, and +25% crit damage.",
    category: "Weapon",
    stats: ["+65 AD", "execute 40%", "+25% crit dmg"],
    cost: 1150,
    artCode: "030",
    icon: "/images/items/graveglass_requiem.webp",
    faction: "Umbri",
    accent: "#e9d5ff",
    tier: 2,
    upgradesFrom: "graveglass_shard",
    effects: { ad: 65, execute: 0.4, executeBonus: 0.35, critMultiplier: 0.25 },
  },
  {
    id: "bastion_colossus",
    name: "Bastion Colossus",
    subtitle: "Thunder Walks With You",
    description:
      "Greaves and shield become one wall: +1.1 speed, +40 armor, +350 HP. Combines Bastion Greaves and Radiant Shield.",
    category: "Armor",
    stats: ["+1.1 speed", "+40 armor", "+350 HP"],
    cost: 800,
    artCode: "013",
    icon: "/images/items/bastion_colossus.webp",
    faction: "Solari",
    accent: "#fde68a",
    tier: 2,
    components: ["bastion_greaves", "radiant_shield"],
    effects: { speed: 1.1, armor: 40, hp: 350 },
  },
  {
    id: "glimmer_diadem",
    name: "Glimmer Diadem",
    subtitle: "Sovereign of the Hoard",
    description:
      "Crown and signet become a throne: +35% kill gold, +0.8 gold per second, +0.5 speed, +35 AP and +120 mana. Combines Glimmer Magnet Crown and Sunspire Signet.",
    category: "Treasure",
    stats: ["+35% kill gold", "+0.8 g/s", "+0.5 speed", "+35 AP"],
    cost: 850,
    artCode: "050",
    icon: "/images/items/glimmer_diadem.webp",
    faction: "Terra",
    accent: "#fde047",
    tier: 2,
    components: ["glimmer_magnet_crown", "sunspire_signet"],
    effects: { goldBonus: 0.35, speed: 0.5, ap: 35, mana: 120, goldPerSec: 0.8 },
  },

  {
    id: "dawnforge_glaive",
    name: "Dawnforge Glaive",
    subtitle: "The Forge Reopens",
    description: "The blade grows a second edge of noon. Grows from Dawnforge Blade: +48 attack damage and +14% attack speed.",
    category: "Weapon",
    stats: ["+48 AD", "+14% AS"],
    cost: 950,
    artCode: "220",
    icon: "/images/items/dawnforge_glaive.webp",
    faction: "Solari",
    accent: "#fbbf24",
    tier: 2,
    upgradesFrom: "dawnforge_blade",
    effects: { ad: 48, attackSpeed: 0.14 },
  },
  {
    id: "sunwheel_aegis",
    name: "Sunwheel Aegis",
    subtitle: "Noon Made Wall",
    description: "The buckler becomes a full circuit of sun. Grows from Sunwheel Buckler: +330 max health and +30 armor.",
    category: "Armor",
    stats: ["+330 HP", "+30 armor"],
    cost: 850,
    artCode: "221",
    icon: "/images/items/sunwheel_aegis.webp",
    faction: "Solari",
    accent: "#fcd34d",
    tier: 2,
    upgradesFrom: "sunwheel_buckler",
    effects: { hp: 330, armor: 30 },
  },
  {
    id: "censer_of_the_zenith",
    name: "Censer of the Zenith",
    subtitle: "The Spire Breathes",
    description: "The censer swings wider than the room. Grows from Censer of Noon: +42 ability power and +0.5 move speed.",
    category: "Relic",
    stats: ["+42 AP", "+0.5 speed"],
    cost: 900,
    artCode: "222",
    icon: "/images/items/censer_of_the_zenith.webp",
    faction: "Solari",
    accent: "#f59e0b",
    tier: 2,
    upgradesFrom: "censer_of_noon",
    effects: { ap: 42, speed: 0.5 },
  },
  {
    id: "aurum_standard",
    name: "Aurum Standard",
    subtitle: "Gold for the Ranks",
    description: "The standard is paid in gold thread. Grows from Legion Standard: +25% kill gold, +160 max health and +0.2 gold per second.",
    category: "Treasure",
    stats: ["+25% kill gold", "+160 HP", "+0.2 g/s"],
    cost: 800,
    artCode: "223",
    icon: "/images/items/aurum_standard.webp",
    faction: "Solari",
    accent: "#fde68a",
    tier: 2,
    upgradesFrom: "legion_standard",
    effects: { goldBonus: 0.25, hp: 160, goldPerSec: 0.2 },
  },
  {
    id: "emberglass_sunflare",
    name: "Emberglass Sunflare",
    subtitle: "A Lens Become a Sun",
    description: "The point of light opens. Grows from Emberglass Lens: +24 ability power and +26 burn damage.",
    category: "Relic",
    stats: ["+24 AP", "+26 burn"],
    cost: 850,
    artCode: "224",
    icon: "/images/items/emberglass_sunflare.webp",
    faction: "Solari",
    accent: "#fb923c",
    tier: 2,
    upgradesFrom: "emberglass_lens",
    effects: { ap: 24, burn: 26 },
  },
  {
    id: "gilded_thundersteps",
    name: "Gilded Thundersteps",
    subtitle: "The Procession Arrives",
    description: "Gold does not slow you down. Grows from Gilded Sabatons: +1.0 move speed, +22 armor and +80 max health.",
    category: "Armor",
    stats: ["+1.0 speed", "+22 armor", "+80 HP"],
    cost: 750,
    artCode: "225",
    icon: "/images/items/gilded_thundersteps.webp",
    faction: "Solari",
    accent: "#facc15",
    tier: 2,
    upgradesFrom: "gilded_sabatons",
    effects: { speed: 1.0, armor: 22, hp: 80 },
  },

  {
    id: "duskveil_reaver",
    name: "Duskveil Reaver",
    subtitle: "The Veil Answers",
    description: "The dagger learns your name. Grows from Duskveil Dagger: +52 attack damage and +0.4 move speed.",
    category: "Weapon",
    stats: ["+52 AD", "+0.4 speed"],
    cost: 950,
    artCode: "232",
    icon: "/images/items/duskveil_reaver.webp",
    faction: "Umbri",
    accent: "#a855f7",
    tier: 2,
    upgradesFrom: "duskveil_dagger",
    effects: { ad: 52, speed: 0.4 },
  },
  {
    id: "grave_choir_dirge",
    name: "Grave Choir Dirge",
    subtitle: "The Choir Finishes",
    description: "The note was never going to end. Grows from Grave Choir Bell: +40 ability power and +24 burn damage.",
    category: "Relic",
    stats: ["+40 AP", "+24 burn"],
    cost: 900,
    artCode: "233",
    icon: "/images/items/grave_choir_dirge.webp",
    faction: "Umbri",
    accent: "#c084fc",
    tier: 2,
    upgradesFrom: "grave_choir_bell",
    effects: { ap: 40, burn: 24 },
  },
  {
    id: "nightshade_shroud",
    name: "Nightshade Shroud",
    subtitle: "The Dark Wears You",
    description: "The veil stops being clothing. Grows from Nightshade Veil: +300 max health and +28 armor.",
    category: "Armor",
    stats: ["+300 HP", "+28 armor"],
    cost: 800,
    artCode: "234",
    icon: "/images/items/nightshade_shroud.webp",
    faction: "Umbri",
    accent: "#a78bfa",
    tier: 2,
    upgradesFrom: "nightshade_veil",
    effects: { hp: 300, armor: 28 },
  },
  {
    id: "tribute_of_the_last_light",
    name: "Tribute of the Last Light",
    subtitle: "The Final Accounting",
    description: "The Duskveil pays its debts at dusk. Grows from Tribute of Ash: +0.8 gold per second and +35 ability power.",
    category: "Treasure",
    stats: ["+0.8 g/s", "+35 AP"],
    cost: 850,
    artCode: "235",
    icon: "/images/items/tribute_of_the_last_light.webp",
    faction: "Umbri",
    accent: "#d8b4fe",
    tier: 2,
    upgradesFrom: "tribute_of_ash",
    effects: { goldPerSec: 0.8, ap: 35 },
  },
  {
    id: "hollow_litany",
    name: "Hollow Litany",
    subtitle: "Every Bead a Name",
    description: "The rosary remembers everyone it was said for. Grows from Hollow Rosary: +34 ability power and +220 max mana.",
    category: "Relic",
    stats: ["+34 AP", "+220 mana"],
    cost: 850,
    artCode: "236",
    icon: "/images/items/hollow_litany.webp",
    faction: "Umbri",
    accent: "#e9d5ff",
    tier: 2,
    upgradesFrom: "hollow_rosary",
    effects: { ap: 34, mana: 220 },
  },
  {
    id: "whisperfang_silence",
    name: "Whisperfang Silence",
    subtitle: "The Last Thing Heard",
    description: "Nothing follows the whisper. Grows from Whisperfang: +42 attack damage, +18% attack speed and execution below 35% for +20%.",
    category: "Weapon",
    stats: ["+42 AD", "+18% AS", "execute 35%"],
    cost: 1000,
    artCode: "237",
    icon: "/images/items/whisperfang_silence.webp",
    faction: "Umbri",
    accent: "#c4b5fd",
    tier: 2,
    upgradesFrom: "whisperfang",
    effects: { ad: 42, attackSpeed: 0.18, execute: 0.35, executeBonus: 0.2 },
  },

  {
    id: "rootdeep_colossus",
    name: "Rootdeep Colossus",
    subtitle: "The Root Walks",
    description: "The maul pulls the rest of the tree with it. Grows from Rootdeep Maul: +55 attack damage and +140 max health.",
    category: "Weapon",
    stats: ["+55 AD", "+140 HP"],
    cost: 1000,
    artCode: "244",
    icon: "/images/items/rootdeep_colossus.webp",
    faction: "Terra",
    accent: "#34d399",
    tier: 2,
    upgradesFrom: "rootdeep_maul",
    effects: { ad: 55, hp: 140 },
  },
  {
    id: "weavebark_bulwark",
    name: "Weavebark Bulwark",
    subtitle: "A Tree in Armor",
    description: "Bark grows over bark until nothing gets through. Grows from Weavebark Cuirass: +380 max health and +26 armor.",
    category: "Armor",
    stats: ["+380 HP", "+26 armor"],
    cost: 850,
    artCode: "245",
    icon: "/images/items/weavebark_bulwark.webp",
    faction: "Terra",
    accent: "#4ade80",
    tier: 2,
    upgradesFrom: "weavebark_cuirass",
    effects: { hp: 380, armor: 26 },
  },
  {
    id: "ledger_of_the_long_harvest",
    name: "Ledger of the Long Harvest",
    subtitle: "The Harvest Compounds",
    description: "Every row pays twice. Grows from Ledger of Seeds: +0.75 gold per second and +150 max health.",
    category: "Treasure",
    stats: ["+0.75 g/s", "+150 HP"],
    cost: 800,
    artCode: "246",
    icon: "/images/items/ledger_of_the_long_harvest.webp",
    faction: "Terra",
    accent: "#86efac",
    tier: 2,
    upgradesFrom: "ledger_of_seeds",
    effects: { goldPerSec: 0.75, hp: 150 },
  },
  {
    id: "orchard_warden_sigil",
    name: "Orchard Warden Sigil",
    subtitle: "The Orchard Remembers",
    description: "The charm is pressed into a seal. Grows from Orchard Warden Charm: +36 ability power and +170 max mana.",
    category: "Relic",
    stats: ["+36 AP", "+170 mana"],
    cost: 800,
    artCode: "247",
    icon: "/images/items/orchard_warden_sigil.webp",
    faction: "Terra",
    accent: "#6ee7b7",
    tier: 2,
    upgradesFrom: "orchard_warden_charm",
    effects: { ap: 36, mana: 170 },
  },
  {
    id: "greenroot_heartwood",
    name: "Greenroot Heartwood",
    subtitle: "Heartwood Never Rots",
    description: "The poultice becomes the wood beneath the bark. Grows from Greenroot Poultice: +340 max health and +0.6 move speed.",
    category: "Armor",
    stats: ["+340 HP", "+0.6 speed"],
    cost: 750,
    artCode: "248",
    icon: "/images/items/greenroot_heartwood.webp",
    faction: "Terra",
    accent: "#10b981",
    tier: 2,
    upgradesFrom: "greenroot_poultice",
    effects: { hp: 340, speed: 0.6 },
  },
  {
    id: "harvest_reaper",
    name: "Harvest Reaper",
    subtitle: "The Field Is Cleared",
    description: "The sickle finishes the season. Grows from Harvest Sickle: +40 attack damage, +18% attack speed and +0.35 move speed.",
    category: "Weapon",
    stats: ["+40 AD", "+18% AS", "+0.35 speed"],
    cost: 900,
    artCode: "249",
    icon: "/images/items/harvest_reaper.webp",
    faction: "Terra",
    accent: "#a3e635",
    tier: 2,
    upgradesFrom: "harvest_sickle",
    effects: { ad: 40, attackSpeed: 0.18, speed: 0.35 },
  },

  {
    id: "prismatic_rend",
    name: "Prismatic Rend",
    subtitle: "Every Angle Bleeds",
    description:
      "The blade finds the seam in the light. Grows from Prismatic Edge: +46 attack damage, +16% attack speed, 15% crit and +15% crit damage.",
    category: "Weapon",
    stats: ["+46 AD", "+16% AS", "15% crit", "+15% crit dmg"],
    cost: 950,
    artCode: "260",
    icon: "/images/items/prismatic_rend.webp",
    faction: "Aether",
    accent: "#60a5fa",
    tier: 2,
    upgradesFrom: "prismatic_edge",
    effects: { ad: 46, attackSpeed: 0.16, critChance: 0.15, critMultiplier: 0.15 },
  },
  {
    id: "mirrorglass_panoply",
    name: "Mirrorglass Panoply",
    subtitle: "Seven Reflections Deep",
    description: "The plate reflects the blow before it lands. Grows from Mirrorglass Plate: +320 max health and +34 armor.",
    category: "Armor",
    stats: ["+320 HP", "+34 armor"],
    cost: 850,
    artCode: "261",
    icon: "/images/items/mirrorglass_panoply.webp",
    faction: "Aether",
    accent: "#93c5fd",
    tier: 2,
    upgradesFrom: "mirrorglass_plate",
    effects: { hp: 320, armor: 34 },
  },
  {
    id: "refraction_orb_eternal",
    name: "Refraction Orb Eternal",
    subtitle: "The Answer Repeats",
    description: "It keeps answering after you stop asking. Grows from Refraction Orb: +46 ability power and +160 max mana.",
    category: "Relic",
    stats: ["+46 AP", "+160 mana"],
    cost: 900,
    artCode: "262",
    icon: "/images/items/refraction_orb_eternal.webp",
    faction: "Aether",
    accent: "#7dd3fc",
    tier: 2,
    upgradesFrom: "refraction_orb",
    effects: { ap: 46, mana: 160 },
  },
  {
    id: "gatekey_of_the_ninth",
    name: "Gatekey of the Ninth",
    subtitle: "Nine Gates, One Key",
    description: "The fragment remembers the whole door. Grows from Gatekey Fragment: +0.6 gold per second, +0.5 move speed and +15% kill gold.",
    category: "Treasure",
    stats: ["+0.6 g/s", "+0.5 speed", "+15% kill gold"],
    cost: 800,
    artCode: "263",
    icon: "/images/items/gatekey_of_the_ninth.webp",
    faction: "Aether",
    accent: "#38bdf8",
    tier: 2,
    upgradesFrom: "gatekey_fragment",
    effects: { goldPerSec: 0.6, speed: 0.5, goldBonus: 0.15 },
  },
  {
    id: "conclave_starchart",
    name: "Conclave Starchart",
    subtitle: "The Sky, Corrected",
    description: "The Conclave fixed the errors in the sky. Grows from Star Chart Etching: +38 ability power and +0.5 move speed.",
    category: "Relic",
    stats: ["+38 AP", "+0.5 speed"],
    cost: 800,
    artCode: "264",
    icon: "/images/items/conclave_starchart.webp",
    faction: "Aether",
    accent: "#bfdbfe",
    tier: 2,
    upgradesFrom: "star_chart_etching",
    effects: { ap: 38, speed: 0.5 },
  },
  {
    id: "nullpoint_breaker",
    name: "Nullpoint Breaker",
    subtitle: "Break the Quiet",
    description: "The gauntlet closes on nothing and something gives. Grows from Nullpoint Gauntlet: +48 attack damage and +120 max mana.",
    category: "Weapon",
    stats: ["+48 AD", "+120 mana"],
    cost: 900,
    artCode: "265",
    icon: "/images/items/nullpoint_breaker.webp",
    faction: "Aether",
    accent: "#818cf8",
    tier: 2,
    upgradesFrom: "nullpoint_gauntlet",
    effects: { ad: 48, mana: 120 },
  },
];

/**
 * Draughts. They are bought and drunk in one click from the strip above the
 * armory grid, so they cost gold and no slot: the only resource a player
 * spends is gold, which keeps them usable at every stage of a match.
 */
export const CONSUMABLES: ShopItem[] = [
  {
    id: "health_potion",
    name: "Health Potion",
    subtitle: "Crimson Draught",
    description:
      "A warm flask of redroot and ember honey. Restores 260 health the moment it is bought, without using an item slot.",
    category: "Relic",
    stats: ["+260 health", "no slot"],
    cost: 120,
    artCode: "006",
    icon: "/images/items/health_potion.webp",
    faction: "Terra",
    accent: "#f87171",
    tier: 1,
    effects: {},
    consumable: { hp: 260 },
  },
  {
    id: "mana_potion",
    name: "Mana Potion",
    subtitle: "Azure Draught",
    description:
      "Cold starlight in glass. Restores 180 mana the moment it is bought, without using an item slot.",
    category: "Relic",
    stats: ["+180 mana", "no slot"],
    cost: 90,
    artCode: "006",
    icon: "/images/items/mana_potion.webp",
    faction: "Aether",
    accent: "#60a5fa",
    tier: 1,
    effects: {},
    consumable: { mana: 180 },
  },
];

export const SHOP_ITEM_BY_ID = Object.fromEntries(
  [...SHOP_ITEMS, ...CONSUMABLES].map((item) => [item.id, item]),
) as Record<ShopItemId, ShopItem>;

/** Every ingredient an item needs, one or two. */
export function itemComponents(item: ShopItem): ShopItemId[] {
  if (item.components) return item.components;
  return item.upgradesFrom ? [item.upgradesFrom] : [];
}

/** Tier-two item that grows out of the given item, if any. */
export function upgradeOf(itemId: ShopItemId): ShopItem | null {
  return (
    SHOP_ITEMS.find(
      (item) => item.upgradesFrom === itemId || item.components?.includes(itemId),
    ) ?? null
  );
}

/** Every item that consumes this one, either as an ascension or a recipe. */
export function successorsOf(itemId: ShopItemId): ShopItem[] {
  return SHOP_ITEMS.filter((item) => itemComponents(item).includes(itemId));
}

/**
 * The armory's shortlist per Entity: what a new player should buy first, in
 * the order the shop's Recommended tab lists it.
 */
export const RECOMMENDED_ITEMS: Record<EntityId, ShopItemId[]> = {
  vanguard: ["bastion_greaves", "radiant_shield", "graveglass_shard", "bastion_colossus"],
  courier: ["emberwing_plume", "sunspire_signet", "emberwing_pyre", "sunspire_zenith"],
  seraph: ["sunspire_signet", "radiant_shield", "radiant_aegis", "sunspire_zenith"],
  nightfall: ["mirrorgate", "graveglass_shard", "mirrorgate_prism", "graveglass_requiem"],
  "solari-legionnaire": [
    "bastion_greaves",
    "radiant_shield",
    "mirrorgate",
    "bastion_colossus",
  ],
  "umbri-thrall": [
    "sunspire_signet",
    "emberwing_plume",
    "graveglass_shard",
    "sunspire_zenith",
  ],
  "gilded-pegasus": [
    "sunspire_signet",
    "radiant_shield",
    "glimmer_magnet_crown",
    "radiant_aegis",
  ],
  "void-stalker": [
    "duskveil_dagger",
    "whisperfang",
    "mirrorgate",
    "prismatic_rend",
  ],
};

export function shopItemArtUrl(artCode: string): string {
  return `https://wqnuijtdmorxprhl.public.blob.vercel-storage.com/glimmerfall/awk-art/AWK_${artCode}_art.webp`;
}

/** Local painted icon when the item has one, else its AWK card art. */
export function shopItemIconUrl(item: ShopItem): string {
  return item.icon ?? shopItemArtUrl(item.artCode);
}

/** `to - from`, so an upgrade applies only what it adds to the owned item. */
export function effectDelta(from: ItemEffects, to: ItemEffects): ItemEffects {
  const delta: ItemEffects = {};
  const keys: (keyof ItemEffects)[] = [
    "ad",
    "ap",
    "hp",
    "armor",
    "speed",
    "mana",
    "attackSpeed",
    "burn",
    "execute",
    "executeBonus",
    "goldBonus",
    "goldPerSec",
    "critChance",
    "critMultiplier",
  ];
  for (const key of keys) {
    const value = (to[key] ?? 0) - (from[key] ?? 0);
    if (value !== 0) delta[key] = Math.round(value * 1000) / 1000;
  }
  return delta;
}
