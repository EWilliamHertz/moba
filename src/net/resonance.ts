import { cleanResonanceName } from "../game/name";

export const RESONANCE_KEY = "glimmerfall.resonance";

export interface ResonanceProfile {
  uid: string;
  name: string;
  nameLower: string;
}

export class NameTakenError extends Error {
  code = "name-taken";

  constructor() {
    super("That resonance name is already claimed.");
  }
}

/** The exact, case-insensitive key used by `resonanceIndex`. */
export function resonanceKey(name: string): string {
  const cleaned = cleanResonanceName(name);
  return (cleaned ?? name.trim().replace(/\s+/g, " ")).toLowerCase();
}

export type GateResolution =
  | { kind: "profile"; name: string; pending?: string }
  | { kind: "claim"; name: string }
  | { kind: "choose"; name: "" };

/**
 * Decide what the gate should do after auth. A provider display name is not an
 * input here on purpose: only the account's resonance document or the pending
 * local claim can name the Entity.
 */
export function resolveGateState(
  profile: ResonanceProfile | null,
  pendingRaw: string | null,
): GateResolution {
  const pending = pendingRaw ? cleanResonanceName(pendingRaw) : null;
  if (!profile) {
    return pending ? { kind: "claim", name: pending } : { kind: "choose", name: "" };
  }
  if (pending && pending.toLowerCase() !== profile.nameLower) {
    return { kind: "profile", name: profile.name, pending };
  }
  return { kind: "profile", name: profile.name };
}

/** Alternatives offered when a claim loses a race or a name is taken. */
export function suggestionsFor(name: string): string[] {
  const base = cleanResonanceName(name) ?? "Resonance";
  const suffixes = [" 2", "-2", "_2", " 3"];
  const seen = new Set<string>();
  const suggestions: string[] = [];
  for (const suffix of suffixes) {
    const room = 16 - suffix.length;
    const candidate = cleanResonanceName(`${base.slice(0, room).trimEnd()}${suffix}`);
    if (!candidate) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push(candidate);
  }
  return suggestions;
}

export function claimErrorMessage(name: string, error: unknown): string {
  if (
    error instanceof NameTakenError ||
    (error as { code?: string } | null)?.code === "name-taken" ||
    (error as { message?: string } | null)?.message === "That resonance name is already claimed."
  ) {
    const alternatives = suggestionsFor(name);
    return alternatives.length
      ? `${name} is already claimed. Try ${alternatives.slice(0, 3).join(", ")}.`
      : `${name} is already claimed. Choose another resonance.`;
  }
  return "The registry could not be reached. Check your connection and try again, or play offline.";
}
