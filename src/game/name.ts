import { isBotName } from "./bots";

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{2,15}$/;

/** Words the game itself uses, so a player cannot wear one as a name. */
const RESERVED_NAMES = ["bot", "admin", "system", "glimmerfall"];

/** Resonance names: 3–16 characters, letters/numbers/spaces/hyphens/underscores. */
export function cleanResonanceName(value: string): string | null {
  const name = value.trim().replace(/\s+/g, " ");
  if (!NAME_PATTERN.test(name)) return null;
  // Bot names stay out of the registry, so a lane or a chat never shows a
  // player under a name the practice roster already owns.
  if (isBotName(name)) return null;
  return RESERVED_NAMES.includes(name.toLowerCase()) ? null : name;
}
