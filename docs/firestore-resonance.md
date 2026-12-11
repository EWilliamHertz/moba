# Firestore rules for the resonance registry

The arena's rules now live in [`../firestore.rules`](../firestore.rules) at the
repository root. That file is the **full** shared ruleset: the existing
`glimmerfall-shared` rules (`users`, `worlds`) plus the arena collections
(`resonances`, `resonanceIndex`, `friendRequests`, `friends`).

It is already deployed to the `cloud.firestore` release of `glimmerfall-shared`,
so signed-in accounts can claim a resonance and add friends. Verified with real
accounts: claim, exact-name lookup, friend request, accept and friend-list read
all succeed, and a stranger is denied.

## Deploying again

```bash
firebase deploy --only firestore:rules --project glimmerfall-shared
```

`firebase.json` in this repo only configures Hosting, so pass the project
explicitly, or add:

```json
{ "firestore": { "rules": "firestore.rules" } }
```

## What the arena paths allow

| Path | Rule |
| --- | --- |
| `resonances/{uid}` | any signed-in entity may `get`; only the owner may create/update; never delete |
| `resonanceIndex/{name}` | signed-in `get`; create only for your own uid and only if the key is free; update only your own entry; delete only your own released name |
| `friendRequests/{to}/incoming/{from}` | recipient can read; sender can create; either side can delete |
| `friends/{uid}/list/{friend}` | owner can read; creating either side requires the matching incoming request, so a client cannot befriend itself |

Names must be 3–16 characters, `^[A-Za-z0-9][A-Za-z0-9 _-]{2,15}$`, matching
`cleanResonanceName` in `src/game/name.ts`.
