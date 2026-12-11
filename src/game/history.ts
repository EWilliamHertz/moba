import { ENTITIES, type EntityId } from "./entities";

/**
 * The last few finished crossings, kept on this device. A match that is not
 * saved anywhere else still leaves a record the player can read in the lobby.
 */
export interface MatchResult {
  /** Queue mode id, e.g. "solo" or "aram". */
  mode: string;
  /** Arena id at the time of the match. */
  map: string;
  entity: EntityId;
  win: boolean;
  kills: number;
  deaths: number;
  /** Match length in whole seconds. */
  seconds: number;
  /** Wall-clock time of the result, so the list can say when it happened. */
  at: number;
}

export const HISTORY_KEY = "glimmerfall.history.v1";
export const HISTORY_LIMIT = 10;

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isResult(value: unknown): value is MatchResult {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<MatchResult>;
  return (
    typeof entry.mode === "string" &&
    typeof entry.map === "string" &&
    typeof entry.entity === "string" &&
    entry.entity in ENTITIES &&
    typeof entry.win === "boolean" &&
    typeof entry.kills === "number" &&
    typeof entry.deaths === "number" &&
    typeof entry.seconds === "number" &&
    typeof entry.at === "number"
  );
}

/** Oldest first is wrong here: the lobby shows the newest crossing on top. */
export function loadHistory(): MatchResult[] {
  const storage = store();
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isResult).slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

/** Adds one result at the top and drops anything past the limit. */
export function addResult(result: MatchResult): MatchResult[] {
  const next = [result, ...loadHistory()].slice(0, HISTORY_LIMIT);
  const storage = store();
  try {
    storage?.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // A blocked quota still returns the list for this session.
  }
  return next;
}
