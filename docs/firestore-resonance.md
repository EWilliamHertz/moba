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
| `friendRequests/{to}/incoming/{from}` | recipient can read; sender can create; either side can delete; `at` must equal the server time, so a client cannot backdate a request |
| `friends/{uid}/list/{friend}` | owner can read; creating either side requires the matching incoming request, so a client cannot befriend itself; `since` must equal the server time |
| `friends/{uid}/list/{friend}` (presence) | the uid named in the path may update **only** `lastSeen` on that copy of the list |
| `blocks/{uid}/list/{blocked}` | owner only; `{ name, at }`; cannot block yourself |
| `chats/{uidA}__{uidB}/messages/{id}` | only the two accounts in the path may read; create needs `from == request.auth.uid`, `text` of 1–240 characters and `at` equal to the server time; no update or delete |

### Chat

The chat document id is the two uids **sorted** and joined by `__`, so both
sides build the same string (`chatThreadKey` in `src/net/social.ts`). Each
message is `{ from, text, at }`. The client listens only while a thread is open
and shows the last 50 messages.

### Presence

A live tab writes `lastSeen` onto each friend's copy of the list every 60
seconds, and once on load. A friend shows `online` while that stamp is under
two minutes old, then the time since the last visit.

### Blocks

`blocks/{uid}/list/{blockedUid}` holds `{ name, at }`. A blocked player is
hidden from the friend list, their chat is closed, and new requests from them
are refused on both sides.

Names must be 3–16 characters, `^[A-Za-z0-9][A-Za-z0-9 _-]{2,15}$`, matching
`cleanResonanceName` in `src/game/name.ts`.
