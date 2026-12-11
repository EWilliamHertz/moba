const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{2,15}$/;

/** Resonance names: 3–16 characters, letters/numbers/spaces/hyphens/underscores. */
export function cleanResonanceName(value: string): string | null {
  const name = value.trim().replace(/\s+/g, " ");
  return NAME_PATTERN.test(name) ? name : null;
}
