import { isBotName } from "../game/bots";
import { cleanResonanceName } from "../game/name";
import type { ResonanceProfile } from "./resonance";

export interface FriendCandidateInput {
  rawName: string;
  selfUid: string;
  selfName: string;
  target: Pick<ResonanceProfile, "uid" | "name"> | null;
  alreadyFriends: boolean;
}

export type FriendCandidateResult =
  | { ok: true; name: string; targetUid: string }
  | { ok: false; error: string };

/**
 * A friend must be an existing account. A missing lookup never falls back to a
 * local placeholder or a bot.
 */
export function checkFriendCandidate(input: FriendCandidateInput): FriendCandidateResult {
  const name = cleanResonanceName(input.rawName);
  if (!name) {
    return {
      ok: false,
      error: "Resonance names are 3–16 letters, numbers, spaces, hyphens or underscores.",
    };
  }
  if (isBotName(name)) {
    return { ok: false, error: "That name belongs to a practice bot, not an account." };
  }
  if (!input.target) {
    return { ok: false, error: "No Entity answers to that resonance name." };
  }
  if (
    input.target.uid === input.selfUid ||
    name.toLowerCase() === input.selfName.trim().toLowerCase()
  ) {
    return { ok: false, error: "That is your own resonance." };
  }
  if (input.alreadyFriends) {
    return { ok: false, error: `${input.target.name} is already on your list.` };
  }
  return { ok: true, name: input.target.name, targetUid: input.target.uid };
}
