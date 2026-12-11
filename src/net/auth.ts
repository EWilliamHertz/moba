import { getApp, getApps, initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type Unsubscribe,
  type User,
} from "firebase/auth";

/**
 * The shared Glimmerfall Firebase project (`glimmerfall-shared`, the same one
 * the TCG and the other Glimmerfall sites use). These web keys are public
 * identifiers, not secrets; the security boundary is Firebase Auth and rules.
 */
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "AIzaSyAQRVknWk24uptdf2aZb-U5M7O-C3H1Thw",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "glimmerfall-shared.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "glimmerfall-shared",
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? "glimmerfall-shared.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "154285910211",
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ??
    "1:154285910211:web:a4f90012b5596e138ada76",
};

export const auth: Auth = getAuth(getApps().length ? getApp() : initializeApp(firebaseConfig));

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export function watchAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export class RedirectingError extends Error {
  code = "auth/redirecting";
}

export function isRedirecting(error: unknown): boolean {
  return (error as { code?: string })?.code === "auth/redirecting";
}

/**
 * Pop-ups are blocked in some embedded previews (Cloud Shell, in-app browsers).
 * When that happens, fall back to a full-page redirect; the user comes back
 * signed in through watchAuth.
 */
export async function signInWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    const code = (error as { code?: string })?.code ?? "";
    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, googleProvider);
      throw new RedirectingError("Redirecting to Google");
    }
    throw error;
  }
}

/** Completes a Google redirect and surfaces any error it came back with. */
export async function completeGoogleRedirect(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await sendEmailVerification(result.user);
  } catch {
    // The account exists; the gate still offers a resend button.
  }
  return result.user;
}

export async function resendVerification(user: User): Promise<void> {
  await sendEmailVerification(user);
}

/** Re-reads the account so a newly clicked verification link is noticed. */
export async function refreshVerification(user: User): Promise<User | null> {
  await reload(user);
  return auth.currentUser;
}

export async function saveResonanceName(user: User, name: string): Promise<void> {
  await updateProfile(user, { displayName: name });
  await reload(user);
}

export async function signOutNow(): Promise<void> {
  await signOut(auth);
}

export function needsEmailVerification(user: User | null): boolean {
  if (!user) return false;
  const passwordAccount = user.providerData.some((info) => info.providerId === "password");
  return passwordAccount && !user.emailVerified;
}

export function explainAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That email and password do not match an account. Create one if this is your first visit.";
    case "auth/email-already-in-use":
      return "That email already has an account. Switch to sign in.";
    case "auth/weak-password":
      return "Use at least 6 characters for the password.";
    case "auth/invalid-email":
      return "That email address is not valid.";
    case "auth/operation-not-allowed":
      return "Email/password sign-in is not enabled for this Firebase project.";
    case "auth/unauthorized-domain": {
      const host = typeof location !== "undefined" ? location.hostname : "this domain";
      return `Firebase project ${firebaseConfig.projectId} does not authorise ${host}. Add the bare hostname (no https:// and no path) under Authentication → Settings → Authorized domains.`;
    }
    case "auth/popup-closed-by-user":
      return "The Google window was closed before finishing.";
    case "auth/popup-blocked":
      return "The browser blocked the Google window. Allow pop-ups for this site and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a moment and try again.";
    default:
      return "Sign-in failed. Try again, or play offline.";
  }
}
