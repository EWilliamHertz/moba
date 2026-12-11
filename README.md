# GLIMMERFALL ARENA

A zero-install, three-lane browser MOBA fought with Entities from the
**Glimmerfall** card set. Sign in, choose your resonance name, pick an Entity,
then push minion waves down the top, mid and bot lanes and shatter the enemy
Nexus before yours falls. Entity select can fill a **3v3** with bots (two
allied Entities and three enemies, one per lane) or drop to a 1v1 mid lane.

## Signing in

The gate uses the shared Glimmerfall Firebase project (`glimmerfall-shared`),
the same one the TCG and the other Glimmerfall sites use:

- **Google** through a popup.
- **Email and password**, where the address must be verified before the lane
  opens. Verification mails and resends are handled by Firebase Auth.
- **Resonance name** — claimed in Firestore and kept unique across accounts, then
  drawn above your Entity in the lane. Guests keep a device-only name.
- **Play offline** exists so the arena still opens without an account; it saves
  nothing.

Override the project with `VITE_FIREBASE_*` variables (see `.env.example`).
Before serving the game from a new domain, add that hosting domain under Firebase
Authentication → Settings → Authorized domains as a **bare hostname** — no
`https://` and no path. Google sign-in opens a popup and falls back to a
full-page redirect when the browser or an embedded preview blocks popups.

## Entities and their kits

Abilities are called **Flashes** (Q, W, E) and **Rites** (R). Every one starts
**unlearned**: your level-1 point can go into Q, W or E, and each level grants
another point. Q/W/E cap at rank 2, the Rite at rank 2 but only at levels 4 and
7. Rank 2 is 40 % stronger than rank 1.

| Entity | Faction | Role | Flashes & Rites |
| --- | --- | --- | --- |
| **Solari Vanguard** | Solari | Bruiser · melee | Q Sunspire Thrust (dash) · W Solar Guard (shield) · E Radiant Cleave (ring) · R First Dawn (ground blast) |
| **Emberwing Courier** | Solari | Mage · ranged | Q Burning Road (line) · W Courier's Haste · E Ember Volley (cone) · R Burning Sky (ground blast) |
| **Citadel Seraph** | Solari | Support · ranged | Q Seraphic Bolt (line) · W Aegis of Dawn (shield) · E Sunspire Bell (heal) · R Sovereign Dawn (damage + self-heal) |
| **The Nightfall King** | Umbri | Assassin · melee | Q Umbral Step (dash) · W Nightfall Veil (shield) · E Soul Toll (ring) · R Crown of Dusk (ground blast) |

Bots fill the other slots and learn their own ranks; the enemy squad is drawn
from the other three names.

## Controls

| Input | Action |
| --- | --- |
| Left- or right-click | Move to the cursor |
| A | Attack the hostile nearest the cursor, or one already in range, and flash your attack range |
| Q W E R | Learn the ability if unlearned, otherwise choose it to cast |
| Left-click after choosing | Aim and confirm the Flash or Rite; right-click cancels |
| S | Hold fire and drop the current order |
| Mouse wheel | Zoom the camera out and in |
| Pointer at a screen edge | Pan the camera that way; hold longer to accelerate |
| Space | Recentre the camera on your Entity |
| Esc | Cancel an aim, otherwise open the pause menu |

Every binding is rebindable in the pause menu, and **Quick cast** can be turned
on there: with quick cast, a key fires immediately at the cursor instead of
waiting for a confirming click.

Entities automatically attack enemy minions and Entities that come into range.
That instinct stops when you press **S** and resumes with the next move or attack
order.

## Pause vote and pause menu

**Esc** freezes a bot match and opens the menu: Resume, Restart, Choose hero,
keybindings, Quick cast, music and volume. The HUD also has a **vote pause**
chip with 5, 10 and 15 minute options. Bots cannot vote, so in a bot match your
vote carries; the crossing freezes for the chosen duration with a live countdown
and a **Resume now** button.

## Rules

- Three lanes (top, mid, bot) run between two Nexuses. A minion wave spawns in
  every lane for each side every 22 seconds (first wave at 5 s): four melee
  minions and one ranged minion.
- Each side has one tower per lane (1500 HP, 9 units of range) and one Nexus
  (2600 HP). A tower prefers minions, then Entities. Destroy the enemy Nexus to
  win.
- Entities gain shared XP from nearby minion deaths and a bounty for kills.
  Levels raise health, mana, attack damage, ability power and armour, up to
  level 8, and grant an ability point. Death costs a respawn timer of 6 s plus
  0.75 s per level.
- Basic attacks are reduced by armour; Flashes and Rites are not.
- Every basic attack launches a visible projectile: bolts for ranged Entities,
  short arcs for melee, sparks for ranged minions and beams for towers.
- Health bars are one segmented bar per unit, with a black line at every 10% of
  the pool; allies read green, enemies red.
- The HUD carries allied Entity portraits beside your hero panel. Each portrait
  has a small orb that stays empty until that ally's **Rite** is learned and off
  cooldown, then fills green.
- Enemy bots lane with their wave, trade with minions and your squad, learn and
  use their kits in range, and retreat toward their Nexus below 28 % health.

The HUD shows both Nexus bars, the clock and wave, your resonance, the Entity
under it, health / mana / XP, kills / deaths / minions, the four Flashes and
Rites with ranks, live cooldowns and tooltips, a kill feed, per-side tower
counts and a fogged minimap with all three lanes.

## Music

Nine Google Flow MP3s (about 24 MB) sit in `public/` and rotate per screen. Each
rotation is shuffled and never repeats the same track twice in a row:

| Screen | Tracks |
| --- | --- |
| Lobby | Before the Road · Lantern Ward · The Long Quiet |
| Entity select | The Choosing · Names in Ash · The Constellation |
| Battle, menu and result | The Sundered Road · Gold and Violet · Nexus Breach |

Mute, track choice and volume live in the music dock and the Esc menu, and
persist in `localStorage`. Browsers only start audio after a gesture, so the
rotation begins with the click that enters the lobby.

## Install on an iPad

The arena is an installable web app: open it in Safari, then Share → **Add to
Home Screen**. The gold star icon, the standalone window and the offline shell
come from `public/manifest.webmanifest`, `public/sw.js` and
`public/icons/*.png`. Installation needs HTTPS (or localhost), and `npm run dev`
never registers the service worker.

The worker caches the shell and small build assets; the 25 MB of GLB models and
the music are fetched live so Safari does not evict the whole cache. The MOBA
still expects a keyboard and mouse — installing on an iPad does not add touch
controls.

## Gameplay server

`server/` is the service that runs behind Caddy on the Oracle box: `GET /health`
and a WebSocket at `/ws`, where a client announces its arena and receives how
many Entities share it. Matches are still simulated in the browser; the server
is the transport an authoritative room loop will plug into, and the lobby footer
shows whether it is reachable.

```bash
ORACLE_HOST=ubuntu@example.com ORACLE_KEY=~/.ssh/id_rsa \
  ARENA_DOMAIN=arena.example.com ./scripts/deploy-arena.sh
```

That rebuilds the client with `VITE_ARENA_SERVER`, ships it and the server to
`/opt/glimmerfall-arena`, installs `ws`, writes the systemd unit and the Caddy
site, reloads Caddy and checks `/health`. The script reads the host, the key and
the domain from `ORACLE_HOST`, `ORACLE_KEY` and `ARENA_DOMAIN`, and stops with a
clear message when one is missing.

## Checks

```bash
npm test         # 111 tests in 8 files: simulation, names, modes, friends
npm run build    # tsc --noEmit, then vite build
npm run dev      # http://localhost:5180
```

`/home` is a small disk, so `scripts/here.mjs` mirrors the source to
`/tmp/glimmermoba-build`, installs there, and runs the real command in the
mirror. `node_modules` and `dist` never appear in this folder.

The tests cover the simulation rather than the pixels: waves spawn in all three
lanes on schedule, allied minions advance, each lane's tower shoots Entities in
range, line Flashes hit what is in front and miss what is behind, mana and
cooldowns gate a second cast, abilities start unlearned, the first point buys a
Flash, the Rite stays locked until level 4, rank 2 hits harder, shields absorb
before health, armour reduces basic attacks, XP levels an Entity and grants
points, bots spend theirs, dead Entities respawn, move and attack orders are
followed, **S holds fire until the next order**, ranged basic attacks spawn a
projectile, structures take damage, a fallen Nexus ends the match, and an
undefended lane resolves instead of stalling. Resonance-name validation is
tested separately.

## Layout

```
src/game/config.ts     three-lane map, tower/nexus/minion stats, wave and XP tuning
src/game/math.ts       x/z vectors, steering, segment distance
src/game/name.ts       resonance-name validation
src/game/entities.ts   the four Entities, ranks, Rite gates, ability scaling
src/game/items.ts      the armory: foundations, ascensions and draughts
src/ui/Shop.tsx        the armory screen
src/game/sim.ts        Entities, orders, abilities, minions, towers, AI, victory
src/render/models.ts   procedural Entities, minions, towers, Nexus, plates, bars
src/render/scene.ts    three lanes, camera, picking, aim preview, effects
src/audio/music.ts     the nine-track rotation, clock, mute and volume
src/ui/EntryGate.tsx   Firebase sign-in, verification and resonance selection
src/net/auth.ts        Firebase Auth wrapper for the shared project
src/App.tsx            input, game loop, HUD, minimap, menu, overlays
src/index.css          the Glimmerfall interface
```

## Limits, honestly

- **Single player, bots only.** There is no matchmaking, room code or second
  human in a lane. Friends, requests and chat are a social layer beside the
  game; a party invite does not start a shared match, so in a bot match your
  "vote" carries and pause timing is local.
- **No saved match record.** Kills and objectives show on the result screen, but
  wins and losses are not written to the account yet.
- **Names are unique among accounts.** A resonance is claimed in Firestore
  (`resonances/{uid}` plus `resonanceIndex/{nameLower}`) inside a transaction, so
  two accounts cannot hold the same name. A guest keeps a device-only name that
  is not reserved for them.
- **Card art and rigged models.** The chooser uses the card art, and each Entity
  has a rigged GLB in `public/models/entities/` with a primitive fallback when a
  model fails to load.
- **No touch camera yet.** The lane wants a mouse and a keyboard; see the iPad
  section above.

## Licence and credits

The code is MIT; see [LICENSE](LICENSE). The art, the 3D models and the music are
not covered by that licence. Their sources and licences are listed in
[public/art/CREDITS.md](public/art/CREDITS.md),
[public/models/CREDITS.md](public/models/CREDITS.md) and
[public/audio/CREDITS.md](public/audio/CREDITS.md).
