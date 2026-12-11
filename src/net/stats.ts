import { doc, increment, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { auth } from "./auth";
import { db } from "./db";

/**
 * The win and loss record for the arena, kept on the account. The Firestore
 * rules only allow a verified owner to write `users/{uid}/stats/arena`, so a
 * guest or an unverified account simply skips the write.
 */
export interface MatchRecord {
  wins: number;
  losses: number;
  matches: number;
  /** Server time of the last finished match, 0 before the first one. */
  lastMatchAt: number;
}

export function canSaveRecord(): boolean {
  return Boolean(auth.currentUser?.emailVerified);
}

/** One increment per finished match. Never awaited by the result screen. */
export async function recordMatch(uid: string, win: boolean): Promise<void> {
  if (!canSaveRecord()) return;
  await setDoc(
    doc(db, "users", uid, "stats", "arena"),
    {
      wins: increment(win ? 1 : 0),
      losses: increment(win ? 0 : 1),
      matches: increment(1),
      lastMatchAt: serverTimestamp(),
    },
    { merge: true },
  );
}

/** Live record for the lobby; a failed read leaves the last value in place. */
export function subscribeMatchRecord(
  uid: string,
  listener: (record: MatchRecord) => void,
): () => void {
  return onSnapshot(
    doc(db, "users", uid, "stats", "arena"),
    (snapshot) => {
      const data = snapshot.data() ?? {};
      const count = (value: unknown) => (typeof value === "number" ? value : 0);
      listener({
        wins: count(data.wins),
        losses: count(data.losses),
        matches: count(data.matches),
        lastMatchAt:
          typeof data.lastMatchAt?.toMillis === "function" ? data.lastMatchAt.toMillis() : 0,
      });
    },
    () => undefined,
  );
}
