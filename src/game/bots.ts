/**
 * Practice bots are a fixed roster, not accounts. They may fill a lane, but
 * their names can never be added to a friend list or party as a real player.
 */
export const BOT_ROSTER = [
  "Ash Vow",
  "Ninefold",
  "Hollow Gale",
  "Cinder Warden",
  "Pale Comet",
  "Vesper Knot",
] as const;

export function isBotName(name: string): boolean {
  const key = name.trim().replace(/\s+/g, " ").toLowerCase();
  return BOT_ROSTER.some((bot) => bot.toLowerCase() === key);
}
