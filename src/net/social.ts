import { useCallback, useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { db, lookupResonance } from "./db";
import { checkFriendCandidate } from "./friendLookup";

export type LobbyMode = "solo1v1" | "solo" | "duo" | "practice" | "custom" | "aram";

export interface MatchOptions {
  mode: LobbyMode;
  /** friends invited to your side */
  party: string[];
  /** friends invited as opponents in a custom game */
  rivals: string[];
  fillBots: boolean;
}

export interface Friend {
  id: string;
  name: string;
  since: number;
  /** Server time of the friend's last visit, 0 when never seen. */
  lastSeen: number;
}

export interface FriendRequest {
  id: string;
  name: string;
  at: number;
}

export interface ChatMessage {
  id: string;
  from: "you" | "them";
  text: string;
  at: number;
}

export type Threads = Record<string, ChatMessage[]>;

export interface BlockedPlayer {
  id: string;
  name: string;
  at: number;
}

export type FriendService = "signed-out" | "guest" | "connecting" | "ready" | "offline";

export interface SocialSession {
  name: string;
  uid: string;
  guest: boolean;
}

export type AddFriendResult =
  | { ok: true; name: string; uid: string }
  | { ok: false; error: string };

export type FriendActionResult = { ok: true } | { ok: false; error: string };

/** A player may send one request to the same account per half minute. */
const REQUEST_WAIT_MS = 30_000;
/** How often a live tab says it is still here. */
const PRESENCE_EVERY_MS = 60_000;
/** Messages shown per thread. Older ones stay in Firestore. */
const THREAD_LIMIT = 50;

/**
 * The chat path is shared by two accounts, so both sides must build the same
 * string: the two uids sorted, joined by a double underscore.
 */
export function chatThreadKey(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join("__");
}

export function makeId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function timestampMs(value: unknown): number {
  const stamp = value as { toMillis?: () => number; seconds?: number } | null;
  if (stamp && typeof stamp.toMillis === "function") return stamp.toMillis();
  if (stamp && typeof stamp.seconds === "number") return stamp.seconds * 1000;
  return typeof value === "number" ? value : 0;
}

/**
 * Friends, requests, blocks and chat live in Firestore and every player is a
 * real resonance account. Presence is a `lastSeen` stamp that each player
 * writes onto the copy of the friend list that points at them.
 */
export function useSocial(session: SocialSession | null) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [threads, setThreads] = useState<Threads>({});
  const [blocked, setBlocked] = useState<BlockedPlayer[]>([]);
  const [service, setService] = useState<FriendService>("signed-out");
  /** Friend ids with an open chat: only these threads hold a listener. */
  const [watched, setWatched] = useState<string[]>([]);
  const requestTimes = useRef<Record<string, number>>({});
  const blockedRef = useRef<string[]>([]);
  const signedInUid = session && !session.guest ? session.uid : null;

  const blockedKey = blocked.map((entry) => entry.id).join("|");
  useEffect(() => {
    blockedRef.current = blockedKey ? blockedKey.split("|") : [];
  }, [blockedKey]);

  useEffect(() => {
    setFriends([]);
    setRequests([]);
    setBlocked([]);
    if (!session) {
      setService("signed-out");
      return;
    }
    if (!signedInUid) {
      setService("guest");
      return;
    }

    let alive = true;
    // One flag per listener: a working request list must never hide a failed
    // friend list behind a green "ready".
    let friendsState: "pending" | "ok" | "fail" = "pending";
    let requestsState: "pending" | "ok" | "fail" = "pending";

    const settle = () => {
      if (!alive) return;
      if (friendsState === "fail" || requestsState === "fail") {
        setService("offline");
        return;
      }
      setService(friendsState === "ok" && requestsState === "ok" ? "ready" : "connecting");
    };

    setService("connecting");

    const friendsUnsub = onSnapshot(
      collection(db, "friends", signedInUid, "list"),
      (snapshot) => {
        if (!alive) return;
        const next = snapshot.docs
          .map((entry) => {
            const data = entry.data();
            return {
              id: entry.id,
              name: typeof data.name === "string" ? data.name : "Unknown Entity",
              since: timestampMs(data.since),
              lastSeen: timestampMs(data.lastSeen),
            };
          })
          .filter((friend) => !blockedRef.current.includes(friend.id))
          .sort((a, b) => a.name.localeCompare(b.name));
        setFriends(next);
        friendsState = "ok";
        settle();
      },
      () => {
        if (!alive) return;
        friendsState = "fail";
        settle();
      },
    );

    const requestsUnsub = onSnapshot(
      collection(db, "friendRequests", signedInUid, "incoming"),
      (snapshot) => {
        if (!alive) return;
        const next = snapshot.docs
          .map((entry) => {
            const data = entry.data();
            return {
              id: entry.id,
              name: typeof data.name === "string" ? data.name : "Unknown Entity",
              at: timestampMs(data.at),
            };
          })
          .sort((a, b) => b.at - a.at);
        setRequests(next);
        requestsState = "ok";
        settle();
      },
      () => {
        if (!alive) return;
        requestsState = "fail";
        settle();
      },
    );

    // A missing block list must not take the friends down with it; it only
    // means nothing is filtered until the read succeeds.
    const blocksUnsub = onSnapshot(
      collection(db, "blocks", signedInUid, "list"),
      (snapshot) => {
        if (!alive) return;
        setBlocked(
          snapshot.docs.map((entry) => {
            const data = entry.data();
            return {
              id: entry.id,
              name: typeof data.name === "string" ? data.name : "Unknown Entity",
              at: timestampMs(data.at),
            };
          }),
        );
      },
      () => undefined,
    );

    return () => {
      alive = false;
      friendsUnsub();
      requestsUnsub();
      blocksUnsub();
    };
  }, [signedInUid, session]);

  // Presence: write only `lastSeen`, only onto each friend's copy of the list.
  const friendKey = friends.map((friend) => friend.id).join("|");
  useEffect(() => {
    if (!signedInUid || !friendKey) return;
    const ids = friendKey.split("|");
    const beat = () => {
      for (const friendId of ids) {
        void setDoc(
          doc(db, "friends", friendId, "list", signedInUid),
          { lastSeen: serverTimestamp() },
          { merge: true },
        ).catch(() => undefined);
      }
    };
    beat();
    const timer = window.setInterval(beat, PRESENCE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [signedInUid, friendKey]);

  const watchThread = useCallback((friendId: string) => {
    setWatched((previous) =>
      previous.includes(friendId) ? previous : [...previous, friendId],
    );
  }, []);

  const unwatchThread = useCallback((friendId: string) => {
    setWatched((previous) => previous.filter((id) => id !== friendId));
    setThreads((previous) => {
      if (!(friendId in previous)) return previous;
      const next = { ...previous };
      delete next[friendId];
      return next;
    });
  }, []);

  const watchKey = watched.join("|");
  useEffect(() => {
    if (!signedInUid || !watchKey) return;
    const unsubs = watchKey.split("|").map((friendId) =>
      onSnapshot(
        collection(db, "chats", chatThreadKey(signedInUid, friendId), "messages"),
        (snapshot) => {
          const next = snapshot.docs
            .map((entry) => {
              const data = entry.data();
              return {
                id: entry.id,
                from: (data.from === signedInUid ? "you" : "them") as "you" | "them",
                text: typeof data.text === "string" ? data.text : "",
                // A write still in flight has no server stamp yet; it is new.
                at: timestampMs(data.at) || Date.now(),
              };
            })
            .sort((a, b) => a.at - b.at)
            .slice(-THREAD_LIMIT);
          setThreads((previous) => ({ ...previous, [friendId]: next }));
        },
        () => undefined,
      ),
    );
    return () => {
      for (const unsubscribe of unsubs) unsubscribe();
    };
  }, [signedInUid, watchKey]);

  const addFriend = useCallback(
    async (raw: string): Promise<AddFriendResult> => {
      if (!session || session.guest) {
        return { ok: false, error: "Sign in with an account to add friends." };
      }
      if (service === "offline") {
        return { ok: false, error: "Friend service offline. Try again when you reconnect." };
      }
      if (service === "connecting") {
        return { ok: false, error: "The friend service is still connecting. Try again in a moment." };
      }

      let target = null;
      try {
        target = await lookupResonance(raw);
      } catch {
        return {
          ok: false,
          error: "The friend service is unavailable. Check your connection and try again.",
        };
      }

      const check = checkFriendCandidate({
        rawName: raw,
        selfUid: session.uid,
        selfName: session.name,
        target,
        alreadyFriends: Boolean(target && friends.some((friend) => friend.id === target.uid)),
      });
      if (!check.ok) return check;

      const targetUid = check.targetUid;
      if (blockedRef.current.includes(targetUid)) {
        return { ok: false, error: "You blocked this player. Unblock them first." };
      }

      const waitLeft = REQUEST_WAIT_MS - (Date.now() - (requestTimes.current[targetUid] ?? 0));
      if (waitLeft > 0) {
        return {
          ok: false,
          error: `Wait ${Math.ceil(waitLeft / 1000)} more seconds before another request to ${check.name}.`,
        };
      }

      try {
        await setDoc(doc(db, "friendRequests", targetUid, "incoming", session.uid), {
          name: session.name,
          at: serverTimestamp(),
        });
        requestTimes.current[targetUid] = Date.now();
        return { ok: true, name: check.name, uid: targetUid };
      } catch {
        return {
          ok: false,
          error: "The request could not be sent. The friend service may be offline.",
        };
      }
    },
    [session, service, friends],
  );

  const acceptRequest = useCallback(
    async (requestId: string): Promise<FriendActionResult> => {
      if (!session || session.guest) {
        return { ok: false, error: "Sign in with an account first." };
      }
      if (blockedRef.current.includes(requestId)) {
        return { ok: false, error: "You blocked this player. Unblock them first." };
      }
      try {
        await runTransaction(db, async (transaction) => {
          const requestRef = doc(db, "friendRequests", session.uid, "incoming", requestId);
          const requestSnapshot = await transaction.get(requestRef);
          if (!requestSnapshot.exists()) throw new Error("request-missing");

          const meRef = doc(db, "resonances", session.uid);
          const themRef = doc(db, "resonances", requestId);
          const [meSnapshot, themSnapshot] = await Promise.all([
            transaction.get(meRef),
            transaction.get(themRef),
          ]);
          if (!meSnapshot.exists() || !themSnapshot.exists()) {
            throw new Error("account-missing");
          }

          transaction.set(doc(db, "friends", session.uid, "list", requestId), {
            name: themSnapshot.data().name,
            since: serverTimestamp(),
          });
          transaction.set(doc(db, "friends", requestId, "list", session.uid), {
            name: meSnapshot.data().name,
            since: serverTimestamp(),
          });
          transaction.delete(requestRef);
        });
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: "The request could not be accepted. It may have been withdrawn.",
        };
      }
    },
    [session],
  );

  const declineRequest = useCallback(
    async (requestId: string): Promise<FriendActionResult> => {
      if (!session || session.guest) {
        return { ok: false, error: "Sign in with an account first." };
      }
      try {
        await deleteDoc(doc(db, "friendRequests", session.uid, "incoming", requestId));
        return { ok: true };
      } catch {
        return { ok: false, error: "The request could not be declined." };
      }
    },
    [session],
  );

  const removeFriend = useCallback(
    async (id: string): Promise<FriendActionResult> => {
      if (!session || session.guest) {
        return { ok: false, error: "Sign in with an account first." };
      }
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, "friends", session.uid, "list", id));
        batch.delete(doc(db, "friends", id, "list", session.uid));
        await batch.commit();
        return { ok: true };
      } catch {
        return { ok: false, error: "That friend could not be removed." };
      }
    },
    [session],
  );

  const blockPlayer = useCallback(
    async (friendId: string): Promise<FriendActionResult> => {
      if (!session || session.guest) {
        return { ok: false, error: "Sign in with an account first." };
      }
      const name = friends.find((entry) => entry.id === friendId)?.name ?? "Unknown Entity";
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, "blocks", session.uid, "list", friendId), {
          name,
          at: serverTimestamp(),
        });
        batch.delete(doc(db, "friends", session.uid, "list", friendId));
        batch.delete(doc(db, "friends", friendId, "list", session.uid));
        await batch.commit();
        return { ok: true };
      } catch {
        return { ok: false, error: "That player could not be blocked." };
      }
    },
    [session, friends],
  );

  const unblockPlayer = useCallback(
    async (blockedUid: string): Promise<FriendActionResult> => {
      if (!session || session.guest) {
        return { ok: false, error: "Sign in with an account first." };
      }
      try {
        await deleteDoc(doc(db, "blocks", session.uid, "list", blockedUid));
        return { ok: true };
      } catch {
        return { ok: false, error: "That player could not be unblocked." };
      }
    },
    [session],
  );

  const send = useCallback(
    (friendId: string, raw: string): boolean => {
      const text = raw.trim().slice(0, 240);
      if (!text || !signedInUid) return false;
      if (blockedRef.current.includes(friendId)) return false;
      void addDoc(
        collection(db, "chats", chatThreadKey(signedInUid, friendId), "messages"),
        { from: signedInUid, text, at: serverTimestamp() },
      ).catch(() => undefined);
      return true;
    },
    [signedInUid],
  );

  return {
    friends,
    requests,
    threads,
    blocked,
    service,
    addFriend,
    acceptRequest,
    declineRequest,
    removeFriend,
    blockPlayer,
    unblockPlayer,
    watchThread,
    unwatchThread,
    send,
  };
}

export type Social = ReturnType<typeof useSocial>;
