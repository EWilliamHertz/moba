import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { cleanResonanceName } from "../game/name";
import { auth } from "./auth";
import {
  NameTakenError,
  resonanceKey,
  type ResonanceProfile,
} from "./resonance";

/**
 * Cloud Shell and localhost previews can sit behind a proxy that drops
 * Firestore's WebChannel stream. Long polling keeps the registry reachable on
 * the dev host without changing production's adaptive transport.
 */
const localFirestore =
  typeof location !== "undefined" &&
  (location.hostname === "localhost" ||
    location.hostname === "127.0.0.1" ||
    location.hostname.endsWith(".cloudshell.dev"));

function connectFirestore() {
  const settings = localFirestore
    ? { experimentalForceLongPolling: true }
    : { experimentalAutoDetectLongPolling: true };
  try {
    return initializeFirestore(auth.app, settings);
  } catch {
    // Hot reload can reach this module after Firestore is already initialized.
    return getFirestore(auth.app);
  }
}

export const db = connectFirestore();

export async function getResonanceProfile(uid: string): Promise<ResonanceProfile | null> {
  const snapshot = await getDoc(doc(db, "resonances", uid));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  const name = typeof data.name === "string" ? data.name : "";
  const nameLower = typeof data.nameLower === "string" ? data.nameLower : resonanceKey(name);
  if (!name || !nameLower) return null;
  return { uid, name, nameLower };
}

/**
 * Exact-name lookup for friend requests. Only the index document is read, then
 * the owner's resonance document, so the index can stay small.
 */
export async function lookupResonance(rawName: string): Promise<ResonanceProfile | null> {
  const name = cleanResonanceName(rawName);
  if (!name) return null;
  const index = await getDoc(doc(db, "resonanceIndex", resonanceKey(name)));
  if (!index.exists()) return null;
  const uid = index.data().uid;
  if (typeof uid !== "string" || !uid) return null;
  return getResonanceProfile(uid);
}

/**
 * Claim a name for a new account, or rename an existing account. Both the
 * profile and the exact index move in one transaction, so two tabs cannot take
 * the same resonance.
 */
export async function claimResonance(uid: string, rawName: string): Promise<ResonanceProfile> {
  const name = cleanResonanceName(rawName);
  if (!name) throw new Error("invalid-name");
  const nameLower = resonanceKey(name);

  return runTransaction(db, async (transaction) => {
    const indexRef = doc(db, "resonanceIndex", nameLower);
    const profileRef = doc(db, "resonances", uid);
    const [indexSnapshot, profileSnapshot] = await Promise.all([
      transaction.get(indexRef),
      transaction.get(profileRef),
    ]);

    const owner = indexSnapshot.exists() ? indexSnapshot.data().uid : null;
    if (owner && owner !== uid) throw new NameTakenError();

    const existing = profileSnapshot.exists() ? profileSnapshot.data() : null;
    const previousKey = typeof existing?.nameLower === "string" ? existing.nameLower : "";

    if (previousKey && previousKey !== nameLower) {
      transaction.delete(doc(db, "resonanceIndex", previousKey));
    }

    transaction.set(indexRef, { uid });
    transaction.set(profileRef, {
      name,
      nameLower,
      createdAt: existing?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { uid, name, nameLower };
  });
}
