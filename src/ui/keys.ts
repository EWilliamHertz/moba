/** A rebindable control action. */
export type BindAction = "q" | "w" | "e" | "r" | "attack" | "stop";

export const BIND_ROWS: { action: BindAction; label: string; hint: string }[] = [
  { action: "q", label: "Flash Q", hint: "first Flash" },
  { action: "w", label: "Flash W", hint: "second Flash" },
  { action: "e", label: "Flash E", hint: "third Flash" },
  { action: "r", label: "Rite R", hint: "ultimate" },
  { action: "attack", label: "Attack", hint: "nearest hostile to cursor" },
  { action: "stop", label: "Hold fire", hint: "drop the order" },
];

/** Human label for a KeyboardEvent.code. */
export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code.replace("Arrow", "").replace("Numpad", "Num ").toUpperCase();
}
