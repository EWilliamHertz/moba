import type { CSSProperties } from "react";
import { GlimmerMark } from "./GlimmerMark";

/**
 * A miniature of the GlimmerFall Universe Network hub, ported from the
 * landing page source (GlimmerFall2 · frontend/src/components/UniverseNexus).
 * Same worlds, same twin-chevron 3-3-3 layout and the same artwork, just scaled
 * down to live in the client's right column. The ninth card is this arena, sat
 * beside the Wiki so the client can always jump into a live lane. Art is copied
 * into /images/network so the client does not depend on the blob store.
 */

interface Site {
  id: string;
  name: string;
  tag: string;
  badge: string;
  tone: string;
  url: string;
  slot: string;
  art: string;
  /** The TCG gets the upright holo card, Manga gets the two-panel spread. */
  kind?: "foil" | "manga";
}

const SITES: Site[] = [
  {
    id: "mmorpg",
    name: "GlimmerFall Online",
    tag: "2D MMORPG",
    badge: "24 ZONES · PVP",
    tone: "#38bdf8",
    url: "https://www.glimmerfall.online",
    slot: "up-wing r1c1",
    art: "/images/network/online.webp",
  },
  {
    id: "tcg",
    name: "GlimmerFall TCG",
    tag: "TCG & STORE",
    badge: "✦ HOLO FOIL",
    tone: "#f2a900",
    url: "https://www.glimmerfalltcg.com",
    slot: "up-peak r1c2",
    art: "/images/network/tcg-bg.webp",
    kind: "foil",
  },
  {
    id: "manga",
    name: "GlimmerFall Manga",
    tag: "SEASON 1 MANGA",
    badge: "CH.01–10",
    tone: "#c084fc",
    url: "https://www.manga.glimmerfall.online",
    slot: "up-wing r1c3",
    art: "/images/network/manga-1.webp",
    kind: "manga",
  },
  {
    id: "arena",
    name: "GlimmerFall Arena",
    tag: "BROWSER MOBA",
    badge: "3V3 · LIVE",
    tone: "#f2a900",
    url: "https://glimmermoba.web.app",
    slot: "center r2c1",
    art: "/images/network/arena.webp",
  },
  {
    id: "wiki",
    name: "GlimmerFall Wiki",
    tag: "WIKI & CODEX",
    badge: "CODEX · LORE",
    tone: "#f4e3b8",
    url: "https://wiki.glimmerfall.online",
    slot: "center r2c2",
    art: "/images/network/wiki.webp",
  },
  {
    id: "tactics",
    name: "GlimmerFall: Tactics",
    tag: "AUTO-BATTLER",
    badge: "SIEGE · 8 WORLDS",
    tone: "#ec4899",
    url: "https://glimmerfall-tactics.web.app",
    slot: "center r2c3",
    art: "/images/network/tactics.webp",
  },
  {
    id: "idle",
    name: "GlimmerFall Idle",
    tag: "IDLE RPG",
    badge: "LV.99 SQUADS",
    tone: "#22e07b",
    url: "https://www.idle.glimmerfall.online",
    slot: "down-wing r3c1",
    art: "/images/network/idle.webp",
  },
  {
    id: "crypts",
    name: "GlimmerFall: Crypts",
    tag: "ROGUELIKE",
    badge: "TWIN-STICK",
    tone: "#f59e0b",
    url: "https://www.crypts.glimmerfall.online",
    slot: "down-valley r3c2",
    art: "/images/network/crypts.webp",
  },
  {
    id: "jrpg",
    name: "GlimmerFall Chronicles",
    tag: "FF-STYLE JRPG",
    badge: "CTB · 10 CH.",
    tone: "#06b6d4",
    url: "https://www.jrpg.glimmerfall.online",
    slot: "down-wing r3c3",
    art: "/images/network/jrpg.webp",
  },
];

function Art({ site }: { site: Site }) {
  if (site.kind === "foil") {
    return (
      <span className="nx-foil">
        <img className="nx-foil-bg" src={site.art} alt="" loading="lazy" />
        <span className="nx-holo">
          <img src="/images/network/tcg-card.webp" alt="" loading="lazy" />
          <i className="nx-rainbow" />
          <i className="nx-glint" />
        </span>
      </span>
    );
  }
  if (site.kind === "manga") {
    return (
      <span className="nx-manga">
        <i>
          <img src="/images/network/manga-1.webp" alt="" loading="lazy" />
        </i>
        <i>
          <img src="/images/network/manga-2.webp" alt="" loading="lazy" />
        </i>
      </span>
    );
  }
  return <img className="nx-img" src={site.art} alt="" loading="lazy" />;
}

export function NetworkScreens() {
  return (
    <aside className="lobby-side network-side">
      <div className="network-head">
        <GlimmerMark size={16} />
        <p className="eyebrow">GlimmerFall Universe Network</p>
        <h2>Nine worlds</h2>
      </div>

      <div className="nx-stage">
        <svg className="nx-lines" viewBox="0 0 300 220" preserveAspectRatio="none" aria-hidden="true">
          <path d="M10 66 L150 8 L290 66" />
          <path d="M10 154 L150 212 L290 154" />
          <path d="M10 66 L10 154" opacity="0.35" />
          <path d="M290 66 L290 154" opacity="0.35" />
        </svg>
        <span className="nx-gem" aria-hidden="true">
          ✦
        </span>

        <div className="nx-grid">
          {SITES.map((site) => (
            <a
              key={site.id}
              className={`nx-card nx-${site.slot.replace(" ", " nx-")}`}
              href={site.url}
              target="_blank"
              rel="noreferrer"
              title={`${site.name} — ${site.tag}`}
              style={{ "--tone": site.tone } as CSSProperties}
            >
              <span className="nx-art">
                <Art site={site} />
                <span className="nx-vignette" />
                <span className="nx-badge">{site.badge}</span>
              </span>
              <span className="nx-meta">
                <span className="nx-tag-row">
                  <span className="nx-tag">{site.tag}</span>
                  <span className="nx-arrow" aria-hidden="true">
                    ↗
                  </span>
                </span>
                <span className="nx-title">{site.name}</span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </aside>
  );
}
