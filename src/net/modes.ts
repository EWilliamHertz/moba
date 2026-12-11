import type { MapId } from "../game/config";
import type { LobbyMode, MatchOptions } from "./social";

/**
 * A queue as it exists on one arena. The same mode id can mean a different
 * fight from map to map: a duel is the long middle of Duskwater and the only
 * road of the Glimmergate, and a "squad" is three roads or not offered at all.
 */
export interface ModeDef {
  id: LobbyMode;
  /** Chip on the mode card. */
  label: string;
  title: string;
  meta: string;
  time: string;
  /** Entities per side when the queue fills. */
  squad: number;
  /** Button copy in the mode sheet. */
  cta: string;
  /** One-line footnote under the mode sheet, written per arena. */
  note: string;
  /** Rolls a random Entity for the player and for every bot. */
  random?: boolean;
}

const SUNDERED_MODES: ModeDef[] = [
  {
    id: "solo",
    label: "Squad 3v3",
    title: "3v3 · all three roads",
    meta: "Bots fill both teams",
    time: "~0:45",
    squad: 3,
    cta: "Play squad 3v3",
    note: "Three roads and two jungle flanks. Your squad takes one road each and the camps are worth fighting for.",
  },
  {
    id: "duo",
    label: "Duo 2v2",
    title: "2v2 · mid and top",
    meta: "One friend holds a road beside you",
    time: "~0:30",
    squad: 2,
    cta: "Play duo 2v2",
    note: "You and one friend take the middle and top roads; bots hold the rest of the map.",
  },
  {
    id: "solo1v1",
    label: "Duel 1v1",
    title: "1v1 · the middle road",
    meta: "One rival, no party, no bots",
    time: "~0:25",
    squad: 1,
    cta: "Play duel 1v1",
    note: "A straight duel down mid. The outer roads are left to their minions, so the first tower falls to whoever wins the middle.",
  },
  {
    id: "custom",
    label: "Custom game",
    title: "Friends vs friends",
    meta: "Pick sides; bots fill the rest",
    time: "instant",
    squad: 3,
    cta: "Play custom room",
    note: "Custom rooms start instantly. Up to two friends can join your side and two can oppose you; empty slots are bots.",
  },
];

const DUSKWATER_MODES: ModeDef[] = [
  {
    id: "solo",
    label: "Squad 3v3",
    title: "3v3 · wide roads",
    meta: "Every rotation is a commitment",
    time: "~1:00",
    squad: 3,
    cta: "Play squad 3v3",
    note: "Three long roads and six terraces. Rotating across this map costs real time, so pick a side of the river and hold it.",
  },
  {
    id: "duo",
    label: "Duo 2v2",
    title: "2v2 · two wide roads",
    meta: "One friend, one long flank",
    time: "~0:40",
    squad: 2,
    cta: "Play duo 2v2",
    note: "You and one friend split the middle and top roads. Bots fill the other side, but the long flanks stay yours to cover.",
  },
  {
    id: "solo1v1",
    label: "Long duel 1v1",
    title: "1v1 · the long middle",
    meta: "One rival across the widest road",
    time: "~0:35",
    squad: 1,
    cta: "Play long duel 1v1",
    note: "A duel down the longest middle road in the game. Camps are far enough away that leaving lane is a real gamble.",
  },
  {
    id: "custom",
    label: "Custom game",
    title: "Friends vs friends",
    meta: "Pick sides; bots fill the rest",
    time: "instant",
    squad: 3,
    cta: "Play custom room",
    note: "Custom rooms start instantly. Up to two friends can join your side and two can oppose you; empty slots are bots.",
  },
];

const GLIMMERGATE_MODES: ModeDef[] = [
  {
    id: "solo1v1",
    label: "Duel 1v1",
    title: "1v1 · one gate each",
    meta: "A straight duel down the only road",
    time: "~0:20",
    squad: 1,
    cta: "Play duel 1v1",
    note: "A duel between the two gates. There is nothing to rotate to, so every trade on the road is the whole game.",
  },
  {
    id: "duo",
    label: "Brawl 2v2",
    title: "2v2 · one road",
    meta: "Two aside, nowhere to hide",
    time: "~0:30",
    squad: 2,
    cta: "Play 2v2 brawl",
    note: "Two a side on the same road. No jungle and no second lane, so the fight only ends when one gate falls.",
  },
  {
    id: "aram",
    label: "ARAM",
    title: "All random · one road",
    meta: "Random Entities, no backing out",
    time: "~0:20",
    squad: 2,
    cta: "Play ARAM",
    note: "ARAM rolls a random Entity for you and for every bot. One road, no backing out, no lanes to hide in.",
    random: true,
  },
  {
    id: "custom",
    label: "Custom game",
    title: "Custom gate",
    meta: "Pick sides; bots fill the rest",
    time: "instant",
    squad: 2,
    cta: "Play custom room",
    note: "Custom rooms start instantly. One friend can join your side and one can oppose you on this map; empty slots are bots.",
  },
];

/**
 * Arena-specific queues. The Glimmergate is a single road, so it runs duels,
 * brawls and ARAM instead of a three-road squad queue; the wide maps never run
 * ARAM because "all random, one lane" needs a map with one lane.
 */
const MODES_BY_MAP: Record<MapId, ModeDef[]> = {
  sundered: SUNDERED_MODES,
  duskwater: DUSKWATER_MODES,
  glimmergate: GLIMMERGATE_MODES,
};

export function modesForMap(mapId: MapId): ModeDef[] {
  return MODES_BY_MAP[mapId] ?? SUNDERED_MODES;
}

export function modeAvailable(mapId: MapId, mode: LobbyMode): boolean {
  return modesForMap(mapId).some((entry) => entry.id === mode);
}

/**
 * The queue as this arena runs it. A mode the arena does not offer falls back
 * to its default so a saved lobby can never queue something impossible.
 */
export function modeFor(mapId: MapId, mode: LobbyMode): ModeDef {
  const list = modesForMap(mapId);
  return list.find((entry) => entry.id === mode) ?? list[0];
}

/** Largest squad the arena offers, for the map card. */
export function maxSquadFor(mapId: MapId): number {
  return modesForMap(mapId).reduce((most, entry) => Math.max(most, entry.squad), 1);
}

/**
 * Entities per side for the match about to start. Custom rooms and a bots-off
 * queue shrink to the bodies that actually joined; practice is always a lone
 * Entity. The result never exceeds what the chosen arena can hold.
 */
export function squadSizeFor(options: MatchOptions, mapId: MapId): number {
  if (options.mode === "practice") return 1;
  const def = modeFor(mapId, options.mode);
  const bodies = 1 + options.party.length;
  if (options.mode === "custom" || !options.fillBots) {
    return Math.max(1, Math.min(def.squad, bodies));
  }
  return def.squad;
}
