import type { EntityId } from "../game/entities";

/** Splash art for each Entity, shared by the selector and the in-match HUD. */
export const ENTITY_ART: Record<EntityId, string> = {
  vanguard: "/images/entities/solari-vanguard.webp",
  courier: "/images/entities/emberwing-courier.webp",
  seraph: "/images/entities/citadel-seraph.webp",
  nightfall: "/images/entities/nightfall-king.webp",
  "solari-legionnaire": "/images/entities/solari-legionnaire.webp",
  "umbri-thrall": "/images/entities/umbri-thrall.webp",
  "gilded-pegasus": "/images/entities/gilded-pegasus.webp",
  "void-stalker": "/images/entities/void-stalker.webp",
};

/**
 * Interim art for the four new Entities: the 3D turnaround renders their rigs
 * were built from. They are not painted splash art, but they keep the roster
 * readable until the Flow portraits land at the ENTITY_ART paths above.
 */
const ENTITY_ART_FALLBACK: Partial<Record<EntityId, string>> = {
  "solari-legionnaire": "/images/entities/3d/solari-legionnaire-3d-ref.jpg",
  "umbri-thrall": "/images/entities/3d/umbri-thrall-3d-ref.jpg",
  "gilded-pegasus": "/images/entities/3d/gilded-pegasus-3d-ref.jpg",
  "void-stalker": "/images/entities/3d/void-stalker-3d-ref.jpg",
};

/**
 * One portrait with a fallback. The four new Entities ship before their
 * painted portraits do, so a missing file lands on the 3D reference instead
 * of a broken-image icon; if both are missing the image is hidden and the
 * tile's own gradient and name still read.
 */
export function EntityArt({
  id,
  className,
  alt = "",
}: {
  id: EntityId;
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src={ENTITY_ART[id]}
      alt={alt}
      className={className}
      loading="lazy"
      onError={(event) => {
        const img = event.currentTarget;
        const fallback = ENTITY_ART_FALLBACK[id];
        if (fallback && img.dataset.fallback !== "1") {
          img.dataset.fallback = "1";
          img.src = fallback;
          return;
        }
        img.style.visibility = "hidden";
      }}
    />
  );
}
