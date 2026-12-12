# GlimmerFall Arena - Roadmap to a Legit Game

Status: December 2026. Current build is a local, bot-backed 3v3 MOBA with Firebase
Auth, a live resonance registry, account friends and requests, nine rotating
tracks, rigged GLB Entities with a procedural fallback, an item shop, and friend
chat that is still device-local. This document keeps the phases that remain; the
finished work is listed under section 0.1.

Constraints:

- No paid services or assets. CC0 assets, free tiers, procedural fallbacks.
- Firebase project `glimmerfall-shared`, hosting site `glimmermoba`.
- `npm test`, `npm run build`, preview on `http://127.0.0.1:4180/`.
- Keep the game playable offline. Never make a network call required to enter a lane.

Priority key: **P0** blocks the next release, **P1** core game feel, **P2** real
social, **P3** "legit game" infrastructure.

---

## 0. Diagnosis: what is actually wrong today

| Area | Current behaviour | What is left |
| --- | --- | --- |
| Space in friend names | Fixed: `isTypingTarget` guards the global shortcuts, so text fields get Space and the arrow keys | Nothing |
| Adding non-existent players | Fixed: `resonanceIndex` lookup, a request needs the other account's acceptance | Nothing |
| Resonance vs Gmail | Fixed: the account resonance wins and the Google name is never used | Nothing |
| Audio | Nine MP3s in a per-screen rotation, music and SFX volumes, synthesised SFX | No crossfade, no master bus, and music keeps playing in a hidden tab |
| 3D | Rigged GLB Entities (eight models) with a procedural fallback | Cast and hit clips are not mapped, and models load only when the avatar is built |
| "Real" multiplayer | Presence only: `/ws` reports the count per arena, matches are local | No authoritative room server, no match invites |
| Client | Settings in the lobby and the pause menu, an error boundary, load states | No focus trap, no touch camera |

---

## 1. P0 - Identity, names and friends (done)

> Status: done. The typing guard, the two-step gate, the resonance registry and
the account-only friend requests ship today. This section stays as the record of
what was wrong and why; do not rebuild it.

### 1.1 Space bar in the friend-list adder (and all text fields)

The regex already allows spaces:

```ts
// src/game/name.ts
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{2,15}$/;
```

The bug is the global shortcut handler in `src/App.tsx`:

```ts
if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
  event.preventDefault();
  if (event.code === "Space") sceneRef.current?.recenter();
}
```

This fires even when the add-friend input, the chat input, login fields or the
rebind dialog has focus. It eats Space and every arrow key.

Fix:

```ts
function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  return (
    element.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)
  );
}

const onKeyDown = (event: KeyboardEvent) => {
  if (isTypingTarget(event.target)) return; // before Escape handling too
  // ...existing shortcut logic
};
```

Apply the same guard in the rebind capture effect and in any future global
listener. Do not gate on `event.key === " "` alone: the input must receive the
character normally.

Tests to add in `src/game/name.test.ts` (or next to the existing name tests):

```ts
expect(cleanResonanceName("Sunspire Echo")).toBe("Sunspire Echo");
expect(cleanResonanceName("  Sunspire   Echo  ")).toBe("Sunspire Echo");
expect(cleanResonanceName("A B C")).toBe("A B C");
expect(cleanResonanceName("   ")).toBeNull();
expect(cleanResonanceName("-Sun")).toBeNull();
```

Add one Playwright assertion: focus "Add by resonance name", type
`Sunspire Echo`, expect the input value to contain the space and the camera not
to recentre. This is the regression test for the exact reported bug.

Acceptance: spaces work in the add-friend field, chat box, login fields, rename
dialog, and keyboard shortcuts still work when no field is focused.

### 1.2 Resonance first, account second

Current flow (wrong):

1. Gate shows a name field.
2. Google sign-in sets `resonance = user.displayName`.
3. The auto-deliver effect sees a name and enters the lobby, skipping the
   chosen-name step.
4. `saveResonanceName` writes the Google name onto the profile.

Target flow:

1. **Step 1 - Claim your resonance.** The first screen asks only for a resonance
   name (3-16 chars, spaces allowed). Show availability if online. Store it in
   `localStorage` under `glimmerfall.resonance` as a *pending claim*.
2. **Step 2 - Sign in.** Google, email/password or "Play offline". The chosen
   name is never derived from the provider.
3. **After auth.**
   - Returning account with a resonance document: that account name wins. If a
     different local name was typed, show "Your account is known as X. Continue
     as X or rename?" Never silently overwrite.
   - New account: claim the pending name in a transaction. If taken, stay on the
     naming step with suggestions (`Sunspire Echo 2`, `Sunspire-Echo`).
   - Never read `user.displayName` for the game name again. Remove
     `saveResonanceName` from the Google path; call it only from an explicit
     rename action.
4. **Guest mode** keeps the local name and clearly says it is device-only.

Data model (Firestore, Spark plan, no Cloud Functions required):

```
resonances/{uid}            { name, nameLower, createdAt, updatedAt }
resonanceIndex/{nameLower}  { uid }          // exact lookup + uniqueness
```

Claim with a client transaction:

```ts
await runTransaction(db, async (tx) => {
  const index = doc(db, "resonanceIndex", nameLower);
  if ((await tx.get(index)).exists()) throw new Error("name-taken");
  tx.set(index, { uid });
  tx.set(doc(db, "resonances", uid), {
    name, nameLower, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
});
```

Rules sketch:

```
match /resonances/{uid} {
  allow get: if request.auth != null;
  allow list: if false;
  allow create, update: if request.auth.uid == uid
    && request.resource.data.nameLower == request.resource.data.name.lower()
    && request.resource.data.name.size() >= 3;
}
match /resonanceIndex/{key} {
  allow get: if request.auth != null;   // exact-name lookup only
  allow list: if false;
  allow create: if request.auth != null && !exists(/databases/$(database)/documents/resonanceIndex/$(key));
  allow update, delete: if false;
}
```

Normalisation: trim, collapse repeated spaces, preserve display casing, compare
on `nameLower`. Reject confusables/homoglyphs later; for now restrict to
Latin letters, digits, space, hyphen and underscore (already the rule).

Edge cases to handle:

- Guest claims a name, then signs in: claim to account; if taken, rename.
- Account already has a name, local storage stale: account wins.
- Two tabs claim simultaneously: transaction makes one fail; show "taken".
- Offline: allow entering as guest with the name, mark it `pending`; offer to
  claim on next sign-in.
- Rename: one rename per 30 days, index doc moved transactionally.
- Sign out clears the session but keeps the last name for convenience.

Acceptance: a new Google account is asked to choose a resonance even when the
Google display name exists; the Google name never appears as the lane name
unless the player types it; returning accounts load their stored name.

### 1.3 Friends must be real accounts; bots are a separate concept

Current `addFriend` creates a local record from any string. Replace it with:

1. Normalise the typed name exactly like the gate.
2. `getDoc(doc(db, "resonanceIndex", nameLower))`.
3. Not found -> inline error: "No Entity answers to that resonance name." Do
   **not** add a friend, do **not** create a bot placeholder.
4. Found -> send a friend request. Add only after acceptance.
5. Self-add -> "That is your own resonance."

Schema:

```
friendRequests/{toUid}/incoming/{fromUid}  { name, at }
friends/{uid}/list/{friendUid}             { name, since }
blocks/{uid}/list/{blockedUid}             { at }
```

Rules must enforce:

- A request can only be created by its sender and only if both resonance docs
  exist (`exists()` checks).
- Only the recipient can accept, and acceptance writes both friend lists.
- A user can only read their own friend lists and requests.
- Blocked users cannot send requests.

UI changes in `src/ui/FriendsPanel.tsx`:

- "Add by resonance name" -> pending state "Request sent".
- Show incoming requests with Accept / Decline.
- Friend rows show real online state (from Realtime Database presence) instead
  of the hard-coded "online - local roster".
- Remove or relabel the old local roster. If the network is unavailable, show
  "Friend service offline" and keep a separate **Practice bots** section.

Bots:

- Define `BOT_ROSTER` (e.g. `Sunspire Echo`, `Ash Vow`, `Ninefold`) in
  `src/game/bots.ts`. These are explicitly labelled **Bot** and are only used by
  "Fill with bots" / practice.
- A bot name can never be added as a friend and a non-account can never appear
  in a party slot.
- Custom room invites list only accepted friends; missing slots are bots, but
  the UI must say "bot" on each filled slot.

Interim (if the social backend is not merged yet): disable "Add" and show
"Accounts only - friend service not connected" rather than silently creating a
fake friend. This satisfies "do not allow adding non-existing accounts".

Acceptance: typing a random name shows "not found"; a real second test account
can be requested, accepted, invited and seen as a friend; bots only come from
the explicit bot roster.

---

## 2. P1 - Audio: master volume, music, SFX

### 2.1 Architecture

Replace the single `<audio>` element with one Web Audio graph:

```
HTMLAudioElement (music) -> MediaElementSource -> musicGain \
                                                         -> masterGain -> limiter -> destination
decoded SFX buffers -> BufferSource -> sfxGain ----------/
```

Files:

- `src/audio/engine.ts` - lazy `AudioContext`, master/music/sfx GainNodes,
  compressor, unlock on first `pointerdown`/`keydown`, `setVolumes()`.
- `src/audio/music.ts` - keep the three tracks, route through `musicGain`,
  crossfade 600-900 ms on scene change, pause when the tab is hidden.
- `src/audio/sfx.ts` - manifest, buffer cache, `playSfx(id, options)` with
  volume, playback rate, stereo pan, per-sound throttle.
- `src/audio/events.ts` - map typed simulation events to sounds.
- `src/game/events.ts` - typed `SimEvent` queue (`cast`, `hit`, `death`,
  `levelUp`, `towerDown`, `nexusHit`, `victory`, ...). The simulation pushes
  events; `App.tsx` drains them each frame. Avoid React state for per-hit SFX.

Audio must stay optional: if `AudioContext` is unavailable or blocked, the game
runs silently and settings still persist.

### 2.2 Music fixes

- Normalise all three masters to about -14 LUFS integrated, -1 dBTP, using
  ffmpeg; keep MP3 160-192 kbps in `public/`.
- Store/keep the WAV masters in `gs://glimmermoba-audio/music/` (already
  uploaded) as the archive, not in the bundle.
- Define loop points (start/end) per track; avoid audible gaps.
- Fade out 400 ms on pause/defeat, fade in on resume.
- Crossfade lobby -> select -> battle instead of hard cuts.
- Duck music by 4-6 dB while a big SFX (victory, nexus) plays.
- Do not restart the same track when only the overlay changes.
- Respect `prefers-reduced-motion`? No, but add a "Music off" default only if
  autoplay is blocked; never start audio before a gesture.

### 2.3 SFX manifest (minimum shippable set)

| Event | Sound | Notes |
| --- | --- | --- |
| UI hover / click / back | soft glimmer tick | very quiet, throttled |
| Ability cast Q/W/E/R | 4 per hero = 16 variants | can share 4 archetypes: blade, bolt, ward, rite |
| Auto-attack launch | whoosh / bow / staff | per hero archetype |
| Hit / critical | impact thud + shimmer | random pitch +/- 8% |
| Minion death | small dissolve | throttled to 6/sec |
| Tower shot / tower destroyed | charge + collapse | |
| Nexus hit / destroyed | low boom + chime | |
| Level up / rank learned | rising chime | |
| Respawn | reverse shimmer | |
| Victory / defeat | short sting | |
| Friend message / request | two-note ping | only when tab visible |
| Error / denied action | muted thud | |

MVP with zero downloads: synthesise the first six with oscillators/noise in
`src/audio/synth.ts` (blip, whoosh, thud, chime). Replace with samples later
without changing call sites.

### 2.4 Settings and persistence

Migrate `glimmerfall.settings.v1` to v2:

```ts
interface AudioSettings {
  master: number;   // 0..1
  music: number;    // 0..1
  sfx: number;      // 0..1
  musicEnabled: boolean;
  sfxEnabled: boolean;
}
```

- Default master 0.8, music 0.35, sfx 0.7.
- Master multiplies both buses; 0 means mute everything.
- Sliders show percentages and are keyboard accessible.
- Settings reachable from the lobby and hero select, not only the pause menu.
- Add "Mute all" and a small speaker toggle in the HUD.
- Persist on every change; clamp values on load.

### 2.5 Asset sources (free/CC0)

- Kenney.nl - UI Audio, Impact Sounds, Digital Audio (CC0).
- Freesound.org - filter licence CC0, prefer short one-shots.
- OpenGameArt.org - CC0 sound packs.
- Pixabay Audio - free licence, check per-file terms.
- Sonniss GDC bundles - royalty-free, huge; trim and normalise.
- Music: existing three tracks; additional tracks from Kevin MacLeod
  (incompetech.com, CC-BY, attribution required) or CC0 composers.
- Record a `public/audio/CREDITS.md` with source URL, author, licence and the
  exact file used. Never ship an asset without a licence entry.

### 2.6 Implementation order

1. `engine.ts` + v2 settings + master/music/sfx sliders (one day).
2. Synth SFX + event queue (1-2 days).
3. Wire cast/hit/death/level/tower/nexus (2 days).
4. Replace synth with CC0 samples, normalise, credit (2-3 days).
5. Music crossfade/ducking/loop polish (1 day).

Acceptance: master at 0 silences everything; music and SFX mute independently;
settings survive reload; no console errors when audio is blocked; at most N
overlapping SFX; no audible click on scene change.

---

## 3. P1 - 3D characters and animation

### 3.1 Strategy: glTF characters, procedural fallback

Keep `buildHero()` as the offline/fallback path. Add real rigged models loaded
lazily, with the same `UnitView` interface so `sim.ts` does not change.

Assets go in:

```
public/models/heroes/vanguard.glb
public/models/heroes/courier.glb
public/models/heroes/seraph.glb
public/models/heroes/nightfall.glb
public/models/animations/idle.glb
public/models/animations/run.glb
public/models/animations/attack.glb
public/models/animations/cast.glb
public/models/animations/hit.glb
public/models/animations/death.glb
public/models/props/
public/models/CREDITS.md
```

### 3.2 Where to get them (free)

| Source | Licence | Use for |
| --- | --- | --- |
| Quaternius (quaternius.com) | CC0 | Low-poly fantasy characters and animation packs; closest match to the four factions |
| KayKit / Kay Lousberg (kaylousberg.itch.io) | CC0 | Adventurer character packs plus a large shared animation library |
| Mixamo (mixamo.com) | Free with Adobe account | Idle, run, attack, cast, hit, death clips; retarget in Blender |
| Kenney Mini Characters | CC0 | Cheap background/minion rigs |
| Sketchfab | CC0 / CC-BY filter | Props and bosses; check each licence |
| Poly Pizza | CC0 | Simple props |
| Khronos glTF Sample Models | Free | Pipeline testing only |

Recommended path with no budget: **KayKit Adventurers (or Quaternius) for the
body + Mixamo clips retargeted in Blender**. Pick one humanoid skeleton for all
four heroes so one animation set works everywhere. Do not mix rigs from
different packs per hero; that multiplies retargeting work.

If none of the fantasy packs fit the art direction, generate a simple base mesh
in Blender, rig it with the same humanoid skeleton, and keep the procedural
weapons/armour. Consistency beats asset count.

### 3.3 Pipeline

1. Download GLB/FBX; record licence and author.
2. Open in Blender: apply transforms, feet at origin, forward +Z or -Z
   consistently, scale 1 unit = 1 metre.
3. Join/retarget animation clips onto the shared skeleton; name them
   `idle`, `run`, `attack`, `cast`, `hit`, `death`.
4. Export glTF 2.0 (.glb), Draco compression, 1k-2k textures, no collision
   meshes.
5. Verify with `npx gltf-transform inspect` and the Three.js editor.
6. Drop into `public/models/...`, update the manifest, add credits.

### 3.4 Runtime code

New files:

- `src/render/assets.ts` - `loadHeroModel(heroId)`, `loadAnimationSet()`,
  `GLTFLoader` + `DRACOLoader`, cache, progress events, total-byte budget.
- `src/render/character.ts` - `CharacterAnimator`:

```ts
type AnimState = "idle" | "run" | "attack" | "cast" | "hit" | "death";

class CharacterAnimator {
  constructor(mixer: THREE.AnimationMixer, clips: Record<AnimState, THREE.AnimationClip>);
  play(state: AnimState, fade = 0.15): void;   // loops idle/run, one-shots others
  update(dt: number): void;
  get busy(): boolean;                          // one-shot still playing
}
```

- `src/render/models.ts` - export `buildHeroFallback()` (current `buildHero`)
  and a `createHeroView()` that returns either the GLB root or the fallback.
- `src/render/scene.ts` - `UnitView` gains `mixer?: THREE.AnimationMixer`,
  `animator?: CharacterAnimator`; the existing `walkPhase`/`swing` code only
  runs when `rig` exists. Call `animator.update(dt)` in the render loop.
- `src/App.tsx` - preload hero models during the lobby/select screen; show a
  small "forging models..." indicator; never block the match on a failed load.

State mapping:

| Game state | Animation |
| --- | --- |
| order move / attack-move | run |
| no order, alive | idle |
| auto-attack windup | attack (one-shot) |
| ability cast | cast (one-shot), upper-body mask later |
| damage taken | hit (brief, additive) |
| death | death (clamp at last frame) |
| respawn | idle with a spawn flash |

Sync: keep the simulation authoritative. Play `attack` when the sim starts the
windup; apply damage at the existing sim time. If the clip's contact frame does
not match, add `attackContact` per hero (seconds) and delay the visual projectile
only, never the damage. Do not move combat logic into animation callbacks.

### 3.5 Performance budget

- Initial download under 8 MB total; per hero under 2 MB compressed.
- One shared skeleton and animation set for all heroes where possible.
- Minions: low-poly GLB or keep procedural; do not give each minion a unique
  skinned mesh.
- `AnimationMixer` only for visible units; pause mixers outside the camera.
- 60 fps target on integrated graphics, 30 fps minimum on software WebGL.
- Texture size 1k for heroes, 512 for minions; no 4k textures.
- Dispose geometries, materials, textures and mixers when units are removed.
- Keep `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`.

Acceptance: all four heroes visibly idle/run/attack/cast/hit/die, no T-pose,
0.15-0.2 s crossfades, no frame spike over 8 ms on a mid GPU, fallback works
when a GLB fails, and the total model payload stays under budget.

---

## 4. P1/P2 - Client fixes and polish

Ordered by user impact:

1. **Input isolation** (the space bug) and a shared `isTypingTarget` helper.
2. **Settings everywhere**: audio panel in lobby/select; bindings and quick cast
   in the same panel; no need to start a match to change volume.
3. **Identity flow** from section 1.2, with clear states: checking, offline,
   name taken, verification pending.
4. **Error boundaries and loading states** for Firebase, model loading and
   audio. Never leave a blank canvas.
5. **Focus management**: trap focus in modals, restore focus on close, visible
   focus rings, `aria-live` for matchmaking and chat.
6. **Responsive HUD**: clamp font sizes, stack the ability bar below 900 px,
   test 1280x720 and 1920x1080; no horizontal scroll.
7. **Name rendering**: `buildNamePlate` truncates at 18 chars; support the full
   16-char resonance with ellipsis and escape HTML/canvas text.
8. **Social states**: request pending, accepted, offline, blocked, "friend
   service offline"; no fake "online" dots.
9. **Bots labelling**: every bot-controlled slot says "Bot"; party slots say
   "Friend - offline" only for real friends.
10. **Reduced motion**: honour `prefers-reduced-motion` for camera shake,
    flashes and long crossfades.
11. **Better onboarding**: a one-lane practice with prompts for A, Q/W/E/R,
    Ctrl level-up, recall and shop-less itemless play.
12. **Persistence**: remember last mode, last hero, volume, bindings and name.
13. **Telemetry without cost**: Firebase Analytics events for queue start,
    match end, errors; no personal data.
14. **Accessibility**: colour contrast on dark panels, keyboard-only path
    through gate -> lobby -> match, screen-reader labels on ability buttons.

---

## 5. P2 - Real friends, invites and custom games

The client currently fakes the social layer. To make it real without a game
server yet:

1. Firestore for accounts, resonance index, friend requests, friend lists,
   party invites and custom-room metadata.
2. Realtime Database for presence (`status/{uid} = {state, at}`), with
   `onDisconnect` cleanup.
3. Invites: `invites/{toUid}/{roomId}`; accept joins the party document.
4. Party: `parties/{partyId}` with leader, members, mode and side assignment.
5. Custom room: code (6 chars), side toggles, ready check, host start.
6. While the match itself is still local, accepting an invite launches a match
   with that friend as a bot and labels it clearly. This is a bridge, not the
   final feature.

Security rules and abuse:

- Only accepted friends can invite.
- Party size caps enforced in rules (3 per side).
- Rate-limit requests client-side and with `request.time` rules.
- Block/report; hide blocked users from search and chat.
- Do not expose emails or UIDs to other clients; only resonance names.
- Profanity/impersonation filter on names; reserved names (`System`, `Bot`,
  `Admin`, `Glimmerfall`) rejected.

Acceptance: two real accounts can become friends, see each other online, chat
(persisted), invite, form a party, start a custom room and place each other on
opposite sides. No non-account can be added.

---

## 6. P3 - Making it a legitimate multiplayer game

The current simulation is local and client-authoritative. Real PvP requires an
authoritative room server. Do not try to run 20 Hz gameplay over Firestore.

Recommended free/cheap path:

- **Colyseus** (MIT, Node) for authoritative rooms, WebSocket state sync,
  matchmaking and reconnection. Host on Cloud Run (scale to zero) or a small
  VPS if available.
- Client prediction for movement and input; server owns damage, cooldowns,
  gold, objectives and collision.
- Fixed server tick (20-30 Hz), snapshot interpolation on the client.
- Room lifecycle: lobby -> draft -> match -> results; reconnect grace 60 s.
- Replays: log inputs, not state, for cheap storage.

Migration stages:

1. Extract `sim.ts` into a shared package used by both client and server.
2. Add a transport interface: local bot driver vs Colyseus room driver.
3. Server hosts 1v1 and 2v2 first; bots fill empty slots.
4. 3v3, matchmaking by hidden MMR, party queue.
5. Anti-cheat basics: server validation of input rate, movement delta, cast
   range/cooldown, line of sight; never trust client cooldowns.
6. Accounts: keep Firebase Auth; verify ID tokens on the game server.
7. Moderation: chat filter, mute/block, report queue, ban list.
8. Release hygiene: privacy policy, terms, age gate, cookie notice, asset
   licences, crash reporting (Sentry free tier), uptime monitoring.

Cost control: Cloud Run free tier plus Firestore Spark is enough for a small
beta; Functions require Blaze, so keep uniqueness/friends as client
transactions plus rules until revenue exists.

Acceptance ("legit game" definition):

- Two players on different devices play the same match with server-authoritative
  results.
- Reconnect restores the match; leaving is penalised.
- No client can grant itself gold, cooldowns, levels or damage.
- Friends, invites and parties work across accounts.
- All assets are licensed and credited; privacy/terms pages exist.
- Crash-free sessions above 99% in beta; matchmaker queue under 60 s for the
  test pool.

---

## 7. Phase plan and effort

Estimates assume one focused developer, part-time weeks.

| Phase | Scope | Effort | Cost |
| --- | --- | --- | --- |
| P0a | Input isolation, space-bar regression test, name validation tests | 0.5 day | 0 |
| P0b | Resonance-first onboarding, Firestore name registry, migration | 3-5 days | 0 (Spark) |
| P0c | Account-only friend requests, bot roster separation | 3-5 days | 0 (Spark) |
| P1a | Audio engine, v2 settings, master/music/sfx sliders | 1-2 days | 0 |
| P1b | Synth SFX + event wiring | 2-3 days | 0 |
| P1c | CC0 sample pass, credits, loudness normalisation | 2-3 days | 0 |
| P1d | glTF hero pipeline, animator, fallback | 2-3 weeks | 0 (CC0/Mixamo) |
| P1e | Client polish list (settings, errors, responsive, a11y) | 1 week | 0 |
| P2 | Presence, invites, party/custom rooms, chat persistence | 2-3 weeks | 0 (Spark) |
| P3 | Authoritative server, 3v3, matchmaking, reconnect, anti-cheat | 6-12 weeks | Cloud Run free tier, domain already owned |
| P4 | Season 1: tutorial, progression, moderation, analytics, release | 3-4 weeks | 0-20/month |

Critical path: P0 identity -> P0 friends -> P2 real social. Audio and 3D can run
in parallel because they do not touch identity. Do not start P3 before the 3v3
simulation and social layer are stable; netcode multiplies every bug.

---

## 8. Immediate next ten tasks

The P0 list that stood here is finished: the typing guard, the name tests, the
display-name removal, the resonance registry, the two-step gate, the account
lookup, `BOT_ROSTER`, the audio buses with SFX, and the GLB loader all ship.

All ten ship as of December 2026: chat lives in Firestore, the README facts
match the code, the portrait archive left `public/`, presence is real, the
`firestore` block is in `firebase.json`, three.js is its own chunk, the model
preload runs before the lane, the GLBs are cached for a year, touch has pinch
zoom and a two-finger pan with a visible Cancel, and CI runs on every push.

Done since: `npm run deploy:firebase` ships `hosting` and `firestore.rules` to
`glimmermoba.web.app` with the service account key, so the 401 blocker is gone.

What is left, in order:

1. Test the rules in the Firestore emulator: chats, blocks, `lastSeen`, and the
   `request.time` checks.
2. Rig and animate the four new Entity models with Rodin, then replace the
   provisional art with the finished renders.
3. Redraw the four original portraits at card size, as the new four now are.

---

## 9. Risks and mitigations

- **Firebase Spark limits**: name lookups are reads; cache the friend's name
  locally and debounce search. Keep the index document tiny.
- **Name squatting**: reserve system names, add a rename cooldown, consider
  reclaiming inactive names after 12 months.
- **No Cloud Functions**: uniqueness and friend acceptance must be transactions
  plus strict rules. Test the rules with the emulator before launch.
- **Asset licences**: keep `public/audio/CREDITS.md` and
  `public/models/CREDITS.md`; never ship an uncredited CC-BY asset.
- **Model scope creep**: one shared skeleton and six clips beats twelve unique
  heroes with no animations.
- **Netcode**: do not build it on the existing float simulation without a
  deterministic fixed-step refactor; budget for it explicitly.
- **Audio autoplay**: always start after a gesture and fail silently.
- **Performance**: software WebGL in CI is slow; use a real GPU for visual QA
  and keep draw calls low.

---

## 10. Definition of done for the social fixes

- [ ] Space works in every text field; Space still recentres when no field is
      focused.
- [ ] A new Google user must choose a resonance; the Google name is never used.
- [ ] Returning users load their account resonance.
- [ ] Non-existent names cannot be added; the UI says "not found".
- [ ] Friend requests require acceptance; only real accounts can be friends.
- [ ] Bots are explicitly labelled and never enter the friend list.
- [ ] Guest mode works offline and can claim its name after signing in.
- [ ] Tests cover names with spaces, taken names, self-add, not-found and the
      Gmail-display-name regression.
