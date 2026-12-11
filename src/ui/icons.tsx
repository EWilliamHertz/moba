/**
 * Crisp stroke icons for the battle controls and lobby tools. Emoji glyphs
 * rendered differently on every OS (and read as toys next to the painted art),
 * so the small buttons use inline SVG that inherits `currentColor` instead.
 */
type IconProps = { size?: number };

function frame(size: number) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
}

/** Armory: a shopping satchel. */
export function ArmoryIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M5.5 8h13l-1.1 11.5H6.6L5.5 8z" />
      <path d="M9 8a3 3 0 0 1 6 0" />
      <path d="M10 12h4" />
    </svg>
  );
}

/** Scoreboard: a bulleted list. */
export function BoardIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1.1" />
      <circle cx="4.5" cy="12" r="1.1" />
      <circle cx="4.5" cy="18" r="1.1" />
    </svg>
  );
}

/** Recall: a returning arrow. */
export function RecallIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4 11a8 8 0 1 1 2.4 6.4" />
      <path d="M4 4.5V11h6.5" />
    </svg>
  );
}

/** Sound on: a speaker with two waves. */
export function SoundOnIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}

/** Sound off: the same speaker, crossed out. */
export function SoundOffIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </svg>
  );
}

/** Pause vote: two bars. */
export function PauseIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M9 5v14M15 5v14" strokeWidth={2.2} />
    </svg>
  );
}

/** Music: a quaver. */
export function MusicIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M9 17.5V5.5l10-2.2v12" />
      <circle cx="6.4" cy="17.6" r="2.6" />
      <circle cx="16.4" cy="15.4" r="2.6" />
    </svg>
  );
}

/** Friends: two figures. */
export function FriendsIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <circle cx="9" cy="8" r="3.1" />
      <path d="M3.5 19.5a5.5 5.5 0 0 1 11 0" />
      <path d="M16 5.6a3.1 3.1 0 0 1 0 4.8" />
      <path d="M17.5 14.4a5.5 5.5 0 0 1 3 5.1" />
    </svg>
  );
}
