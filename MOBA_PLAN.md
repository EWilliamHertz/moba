# GLIMMERFALL ARENA — GAME PLAN

**Pitch:** a fast, readable 3v3 lane MOBA with the lane discipline of Heroes of
Newerth and the clarity of League of Legends, set in the Glimmerfall card
universe

---

## 1. The twist: Constellations


### Signature map event: The Glimmerfall

At **20:00** the central shard of the map collapses for 90 seconds. The three
lanes briefly connect through a central arena, the two jungle bosses wake, and
the first team to claim the shard gains a one-time **Solar/Umbri boon** (choose:
team-wide shield or a free Echo). When the map re-forms, every tower destroyed
during the Glimmerfall stays destroyed. One dramatic, predictable teamfight
moment per match — and a comeback lever that is not a coin flip.

---

## 2. Feel: what we borrow, what we drop

Keep the HoN/LoL senses the user asked for:

- Last hits and **denies** (HoN) on allied low-health minions.
- A real laning phase: creep equilibrium, pull camps, rune/well timers.
- Towers that punish dives; a Nexus that ends the game.
- Items with recipes, a courier-free shop at base, TP scrolls/recall.
- Skill shots, jukes, turn rates kept low and responsive (no HoN turn-rate
  clunk), readable silhouettes and colour-coded teams (gold vs violet).
- Fog of war, wards, and a minimap you can actually read.

Drop or simplify for a first release:

- No 40-minute farming simulator: **target 20–28 minute matches**.
- No courier micro, no rune randomness beyond two fixed pits.
- No 100-hero roster at launch: **8–12 Entities**, each with 4 Flashes/Rites.

Player count: **3v3** first. Three lanes, one Entity per lane, no dedicated
jungler (the two pits are contestable by laners). 5v5 is a later mode, not the
first netcode target.

---

## 3. The map: The Sundered Road

A triangular three-lane map on floating shards, bases at opposite corners:

- **Solari lane (top):** wide, open, good for ranged siege.
- **Verdant lane (bottom):** tight, with brush and a pull camp.
- **Aether lane (mid):** shortest, highest wave value, rune well on each side.
- **The Glimmer river** cuts the middle; two boss pits sit off-lane (Astral
  Beacon and Umbri Duskveil).
- **Three Glimmer wells** (one per lane) are capture points that grant team
  vision and a small passive Glimmer trickle — not a second currency; they fund
  wards and the Glimmerfall boon.

Towers: two per lane per side (outer + inner), plus one Nexus guard. Destroying
an inner tower opens the base; the Nexus is shielded until at least two lanes
are broken. No inhibitors in v1 — the Glimmerfall event replaces the "super
minions" pressure valve.

Jungle: four camps per side, one buff camp (Glimmer Wisp: ability haste), one
objective pit per side. Camps respawn on a fixed 90 s timer, not random.

---

## 4. Entities and roles at launch

Current four are the tutorial Constellation:

| Entity | Role | Lane |
| --- | --- | --- |
| Solari Vanguard | melee bruiser / initiator | top |
| Emberwing Courier | ranged poke / roamer | mid |
| Citadel Seraph | support / zone control | bottom |
| The Nightfall King | assassin / execute | jungle-ish |

Add four more from the card set (faction pairs), then four flex picks. Every
Entity needs: one skill shot, one defensive tool, one mobility or zone tool, and
one Rite that changes a teamfight. The current four already follow that shape.

---

## 5. Economy and progression

- **Gold:** passive trickle + last hits + denies + tower/objective bounty.
- **XP:** shared in lane radius; Ascension at 6 and 11 is the spike.
- **Items:** six slots, ~30 items at launch, recipe tree visible in shop.
  Starting items, boots, one defensive, one offensive, one utility.
- **Respawn:** 6 s + 0.75 s per level, plus a team-wide "Glimmer debt" that
  slows the next Ascension by 20 s — dying at 5 should hurt the act change.
- **No talents.** Echoes are the talent tree, and they are drafted, not ground
  out.

---

## 6. Multiplayer architecture

Recommended first implementation:

- **Authoritative host** runs the existing simulation at a fixed 30 Hz tick.
  The second player (and bots) send input frames; the host broadcasts snapshots
  at 15–20 Hz. Clients render with interpolation and a small input delay.
- **Transport:** a small Node WebSocket server for 3v3 (room codes), because
  Firebase Realtime Database round-trips are too slow for skill shots. Firebase
  stays for identity, profiles, Constellation saved loadouts and match history.
- **Fallback:** Firebase RTDB room codes for a same-region friendly match if a
  persistent server is not available; acceptable for a lane brawler, not for
  ranked.
- **Bots:** the existing lane AI fills empty slots; it already trades, retreats
  and uses its kit.

Cloud Shell is fine for development and for two friends testing on the same
session, not for public matchmaking. A small always-on host (Fly/Render/VPS) is
needed for that.

---

## 7. Audio and art

- **SFX now:** WebAudio synthesis (attack, hit, cast, shield, death, tower,
  victory) so there are no asset dependencies; a mute and volume control.
- **Music:** one menu loop and one battle loop. User is sourcing this from
  Google Flow; export MP3/WAV into `public/audio/`.
- **Entity select art:** the real Glimmerfall card art is now cropped into the
  chooser. Keep card frames for the draft screen; use the painted window for
  in-game portraits.
- **3D:** procedural Entities stay until GLB/glTF models exist. The render layer
  is already isolated, so swapping models is a contained change.

---

## 8. Roadmap

**P0 — done / now**
One-lane arena, four Entities, projectiles, auto-attack + S, Flashes & Rites
tooltips, resonance nameplates, Firebase gate on `glimmerfall-shared`, edge-pan
camera, XP tracker, card art in the chooser.

**P1 — three lanes + feel (next)**
Triangular map, six towers, lane pathing, Glimmer wells, minimap, SFX, mute.
Single-player vs bots. This is the largest visual change and does not need
netcode.

**P2 — online 3v3**
WebSocket room server, host-authoritative loop, input/snapshot protocol,
reconnect, lobby with room code, bots fill.

**P4 — content**
Four more Entities, item shop, two bosses, Glimmerfall event, ranked-lite MMR.

**P5 — polish**
GLTF models, music, voice lines, mobile touch controls, spectator mode.

---

## 9. Risks and decisions

- **Scope:** three lanes + netcode + Constellation is months, not days. P1 and
  P2 are separable; the twist (P3) must not block them.
- **Netcode:** host authority is simple but host migration is not; accept "host
  leaves, match ends" for v1.
- **Balance:** three-form heroes multiply tuning space. Start with 4 Entities ×
  fixed Constellation orders (pre-made trios), unlock free drafting later.
- **Shared Firebase:** `glimmerfall-shared` is used by the TCG. Keep arena data
  in its own namespaced collections/rules; never touch existing collections.
- **Open questions for the user** are in `message17.txt` (match length,
  multiplayer model, model sources, music, final domain).
