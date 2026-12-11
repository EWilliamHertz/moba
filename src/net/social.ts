import { useCallback, useEffect, useState } from "react";
import {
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

const THREADS_KEY = "glimmerfall.friendThreads.v1";

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A blocked storage quota still keeps the thread for this session.
  }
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
 * Friends live in Firestore and must be real resonance accounts. Chat threads
 * are still device-local until the P2 chat sync lands.
 */
export function useSocial(session: SocialSession | null) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [threads, setThreads] = useState<Threads>(() => load<Threads>(THREADS_KEY, {}));
  const [service, setService] = useState<FriendService>("signed-out");
  const signedInUid = session && !session.guest ? session.uid : null;

  useEffect(() => save(THREADS_KEY, threads), [threads]);

  useEffect(() => {
    setFriends([]);
    setRequests([]);
    if (!session) {
      setService("signed-out");
      return;
    }
    if (!signedInUid) {
      setService("guest");
      return;
    }

    let alive = true;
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
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        setFriends(next);
        setService("ready");
      },
      () => {
        if (alive) setService("offline");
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
        setService("ready");
      },
      () => {
        if (alive) setService("offline");
      },
    );

    return () => {
      alive = false;
      friendsUnsub();
      requestsUnsub();
    };
  }, [signedInUid, session]);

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

      try {
        await setDoc(doc(db, "friendRequests", check.targetUid, "incoming", session.uid), {
          name: session.name,
          at: serverTimestamp(),
        });
        return { ok: true, name: check.name, uid: check.targetUid };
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

  const send = useCallback((friendId: string, raw: string): boolean => {
    const text = raw.trim().slice(0, 240);
    if (!text) return false;
    const message: ChatMessage = {
      id: makeId("m"),
      from: "you",
      text,
      at: Date.now(),
    };
    setThreads((previous) => ({
      ...previous,
      [friendId]: [...(previous[friendId] ?? []), message].slice(-40),
    }));
    return true;
  }, []);

  return {
    friends,
    requests,
    threads,
    service,
    addFriend,
    acceptRequest,
    declineRequest,
    removeFriend,
    send,
  };
}

export type Social = ReturnType<typeof useSocial>;
