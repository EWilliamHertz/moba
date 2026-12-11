import { useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { cleanResonanceName } from "../game/name";
import { GlimmerMark } from "./GlimmerMark";
import {
  completeGoogleRedirect,
  explainAuthError,
  isRedirecting,
  needsEmailVerification,
  refreshVerification,
  registerWithEmail,
  resendVerification,
  signInWithEmail,
  signInWithGoogle,
  signOutNow,
  watchAuth,
} from "../net/auth";
import { claimResonance, getResonanceProfile } from "../net/db";
import {
  RESONANCE_KEY,
  claimErrorMessage,
  resolveGateState,
} from "../net/resonance";

export interface Session {
  name: string;
  uid: string;
  email: string | null;
  guest: boolean;
}

type GateStep = "name" | "signin" | "claim" | "conflict";

/**
 * Resonance first, account second. The provider's display name is deliberately
 * never read: it must not become the Entity name without the player typing it.
 */
export function EntryGate({ onReady }: { onReady: (session: Session) => void }) {
  const [checking, setChecking] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [step, setStep] = useState<GateStep>(() =>
    localStorage.getItem(RESONANCE_KEY) ? "signin" : "name",
  );
  const [nameInput, setNameInput] = useState(() => localStorage.getItem(RESONANCE_KEY) ?? "");
  const [accountName, setAccountName] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const delivered = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const enter = (account: User, name: string) => {
    if (delivered.current) return;
    delivered.current = true;
    localStorage.setItem(RESONANCE_KEY, name);
    onReadyRef.current({
      name,
      uid: account.uid,
      email: account.email,
      guest: false,
    });
  };

  useEffect(() => {
    // A blocked or slow auth SDK must never trap the gate on "Reading your
    // resonance…": after a few seconds the offline path is offered.
    const fallback = window.setTimeout(() => setChecking(false), 4000);
    const unsubscribe = watchAuth((next) => {
      window.clearTimeout(fallback);
      setUser(next);
      setChecking(false);
      if (!next) {
        delivered.current = false;
        setAccountName(null);
        setPendingName(null);
        setStep(localStorage.getItem(RESONANCE_KEY) ? "signin" : "name");
      }
    });
    return () => {
      window.clearTimeout(fallback);
      unsubscribe();
    };
  }, []);

  // A Google redirect lands back here; report configuration errors instead of
  // failing silently.
  useEffect(() => {
    let alive = true;
    completeGoogleRedirect().catch((redirectError) => {
      if (alive) setError(explainAuthError(redirectError));
    });
    return () => {
      alive = false;
    };
  }, []);

  // Load the account's claim. A new account is always asked for a resonance,
  // even when Google supplied a display name.
  useEffect(() => {
    if (!user || delivered.current || needsEmailVerification(user)) return;
    let alive = true;
    setProfileLoading(true);
    setError("");

    getResonanceProfile(user.uid)
      .then((profile) => {
        if (!alive) return;
        const resolved = resolveGateState(profile, localStorage.getItem(RESONANCE_KEY));
        setAccountName(profile?.name ?? null);
        if (resolved.kind === "profile") {
          setNameInput(resolved.name);
          if (resolved.pending) {
            setPendingName(resolved.pending);
            setStep("conflict");
            return;
          }
          setPendingName(null);
          enter(user, resolved.name);
          return;
        }
        setNameInput(resolved.kind === "claim" ? resolved.name : "");
        setPendingName(null);
        setStep("claim");
      })
      .catch(() => {
        if (!alive) return;
        setError("Could not reach the resonance registry. You can still play offline.");
        setStep("claim");
      })
      .finally(() => {
        if (alive) setProfileLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [user]);

  const run = async (task: () => Promise<void>) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await task();
    } catch (taskError) {
      if (isRedirecting(taskError)) {
        setNotice("Opening Google…");
        return;
      }
      setError(explainAuthError(taskError));
    } finally {
      setBusy(false);
    }
  };

  const handleName = (event: FormEvent) => {
    event.preventDefault();
    const name = cleanResonanceName(nameInput);
    if (!name) {
      setError("Use 3–16 characters: letters, numbers, spaces, hyphens or underscores.");
      return;
    }
    localStorage.setItem(RESONANCE_KEY, name);
    setNameInput(name);
    setError("");
    setStep("signin");
  };

  const handleGoogle = () =>
    run(async () => {
      const next = await signInWithGoogle();
      setUser(next);
    });

  const handleEmail = () => {
    void run(async () => {
      if (mode === "register") {
        const next = await registerWithEmail(email, password);
        setUser(next);
        setNotice(`Verification sent to ${next.email ?? email}. Open the link, then press “I have verified”.`);
      } else {
        const next = await signInWithEmail(email, password);
        setUser(next);
        if (needsEmailVerification(next)) {
          setNotice("This account still needs its email verified before entering the lane.");
        }
      }
    });
  };

  const handleResend = () =>
    run(async () => {
      if (!user) return;
      await resendVerification(user);
      setNotice("A fresh verification link is on its way.");
    });

  const handleVerified = () =>
    run(async () => {
      if (!user) return;
      const next = await refreshVerification(user);
      setUser(next);
      if (next && !needsEmailVerification(next)) {
        setNotice("Verified. Your resonance is next.");
      } else {
        setError("The address is still unverified. Give the link a moment, then try again.");
      }
    });

  const handleClaim = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    const name = cleanResonanceName(nameInput);
    if (!name) {
      setError("Use 3–16 characters: letters, numbers, spaces, hyphens or underscores.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const profile = await claimResonance(user.uid, name);
      setAccountName(profile.name);
      setPendingName(null);
      setNameInput(profile.name);
      enter(user, profile.name);
    } catch (claimError) {
      setError(claimErrorMessage(name, claimError));
    } finally {
      setBusy(false);
    }
  };

  const handleUsePending = async () => {
    if (!user || !pendingName) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const profile = await claimResonance(user.uid, pendingName);
      setAccountName(profile.name);
      setPendingName(null);
      setNameInput(profile.name);
      enter(user, profile.name);
    } catch (claimError) {
      setError(claimErrorMessage(pendingName, claimError));
    } finally {
      setBusy(false);
    }
  };

  const handleContinueAccount = () => {
    if (!user || !accountName) return;
    localStorage.setItem(RESONANCE_KEY, accountName);
    enter(user, accountName);
  };

  const handleGuest = () => {
    const name = cleanResonanceName(nameInput);
    if (!name) {
      setError("Choose a resonance name first: 3–16 characters.");
      return;
    }
    localStorage.setItem(RESONANCE_KEY, name);
    onReadyRef.current({ name, uid: "guest", email: null, guest: true });
  };

  const handleSignOut = () =>
    run(async () => {
      await signOutNow();
      delivered.current = false;
      setUser(null);
      setAccountName(null);
      setPendingName(null);
      setNotice("");
      setStep(localStorage.getItem(RESONANCE_KEY) ? "signin" : "name");
    });

  const unverified = needsEmailVerification(user);

  return (
    <div className="overlay gate">
      <div className="gate-panel">
        <GlimmerMark size={54} className="gate-mark" />
        <p className="eyebrow">Glimmerfall · The Sundered Road</p>
        <h1 className="wordmark small">
          GLIMMER<span>FALL</span> ARENA
        </h1>

        {checking ? (
          <p className="muted">Reading your resonance…</p>
        ) : unverified && user ? (
          <>
            <h2 className="gate-title">Verify your email</h2>
            <p className="muted">
              We sent a link to <b className="ink">{user.email}</b>. Verify it, then continue to
              claim your resonance name.
            </p>
            <div className="gate-actions">
              <button className="cta" onClick={handleVerified} disabled={busy}>
                I have verified
              </button>
              <button className="ghost" onClick={handleResend} disabled={busy}>
                Resend email
              </button>
              <button className="linkish" onClick={handleSignOut} disabled={busy}>
                Sign out
              </button>
            </div>
          </>
        ) : user && profileLoading ? (
          <p className="muted">Reading your account's resonance…</p>
        ) : user && step === "conflict" && accountName && pendingName ? (
          <>
            <h2 className="gate-title">This account already has a resonance</h2>
            <p className="muted">
              Your account walks as <b className="ink">{accountName}</b>. This device had{" "}
              <b className="ink">{pendingName}</b> saved.
            </p>
            <div className="gate-actions">
              <button className="cta" onClick={handleContinueAccount} disabled={busy}>
                Continue as {accountName}
              </button>
              <button className="ghost" onClick={() => void handleUsePending()} disabled={busy}>
                Use {pendingName} instead
              </button>
            </div>
            <p className="muted tiny">
              Using the device name renames your account and releases the old name. Nothing is
              overwritten silently.
            </p>
            <button className="linkish" onClick={handleSignOut} disabled={busy}>
              Sign out
            </button>
          </>
        ) : user && step === "claim" ? (
          <form onSubmit={handleClaim} className="gate-form">
            <h2 className="gate-title">Claim your resonance</h2>
            <p className="muted">
              Signed in as <b className="ink">{user.email ?? "your account"}</b>. Choose the name
              that follows your Entity in the lane — your provider name is not used.
            </p>
            <label className="field">
              <span>Resonance name</span>
              <input
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                maxLength={16}
                placeholder="e.g. Sunspire Echo"
                autoFocus
              />
            </label>
            <div className="gate-actions">
              <button className="cta" type="submit" disabled={busy}>
                {busy ? "Claiming…" : "Claim this name"}
              </button>
              <button className="linkish" type="button" onClick={handleSignOut} disabled={busy}>
                Sign out
              </button>
              <button className="linkish" type="button" onClick={handleGuest} disabled={busy}>
                Play offline with this name
              </button>
            </div>
            <p className="muted tiny">
              Names are unique across Glimmerfall. If someone claimed it first, you will be offered
              alternatives. Offline play keeps the name on this device only.
            </p>
          </form>
        ) : !user && step === "name" ? (
          <form onSubmit={handleName} className="gate-form">
            <h2 className="gate-title">Claim your resonance</h2>
            <p className="muted">
              Choose the name that appears above your Entity. Spaces are allowed. You will sign in
              next, and this name stays yours.
            </p>
            <label className="field">
              <span>Resonance name</span>
              <input
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                maxLength={16}
                placeholder="e.g. Sunspire Echo"
                autoFocus
              />
            </label>
            <div className="gate-actions">
              <button className="cta" type="submit">
                Continue
              </button>
              <button className="linkish" type="button" onClick={() => setStep("signin")}>
                I already have a resonance
              </button>
            </div>
          </form>
        ) : (
          <div className="gate-form">
            <h2 className="gate-title">Sign in to take the lane</h2>
            <p className="muted">
              Your chosen resonance follows you across devices. Sign in with Google, a verified
              email account, or play offline on this device only.
            </p>

            {nameInput ? (
              <div className="gate-chosen">
                <span>Your resonance</span>
                <b>{nameInput}</b>
                <button type="button" onClick={() => setStep("name")}>
                  Change
                </button>
              </div>
            ) : (
              <button className="ghost" type="button" onClick={() => setStep("name")}>
                Choose a resonance first
              </button>
            )}

            <button className="cta google" type="button" onClick={handleGoogle} disabled={busy}>
              Continue with Google
            </button>

            {!emailOpen ? (
              <button
                className="ghost"
                type="button"
                onClick={() => setEmailOpen(true)}
                disabled={busy}
              >
                Sign in with email
              </button>
            ) : (
              <div className="email-block">
                <label className="field">
                  <span>Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                  />
                </label>
                <label className="field">
                  <span>Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    minLength={6}
                    required
                  />
                </label>
                <div className="gate-actions">
                  <button className="cta" type="button" onClick={handleEmail} disabled={busy}>
                    {mode === "register" ? "Create account" : "Sign in"}
                  </button>
                  <button
                    className="linkish"
                    type="button"
                    onClick={() => setMode(mode === "register" ? "signin" : "register")}
                  >
                    {mode === "register" ? "I already have an account" : "Create an account"}
                  </button>
                </div>
              </div>
            )}

            <button className="linkish" type="button" onClick={handleGuest} disabled={busy}>
              Play offline (nothing is saved)
            </button>
          </div>
        )}

        {notice && <p className="gate-notice">{notice}</p>}
        {error && <p className="gate-error">{error}</p>}
        <p className="muted tiny">
          Accounts live in the shared Glimmerfall Firebase project (glimmerfall-shared). Email
          accounts must verify their address before the gate opens.
        </p>
      </div>
    </div>
  );
}
