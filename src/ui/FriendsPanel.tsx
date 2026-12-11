import { useEffect, useState, type FormEvent } from "react";
import type { Social } from "../net/social";
import { GlimmerMark } from "./GlimmerMark";

/** Presence is true while the friend stamped the list in the last two minutes. */
const PRESENCE_WINDOW_MS = 120_000;

function seenLabel(lastSeen: number, now: number): string {
  if (!lastSeen) return "offline";
  const age = Math.max(0, now - lastSeen);
  if (age < PRESENCE_WINDOW_MS) return "online";
  const minutes = Math.round(age / 60_000);
  if (minutes < 60) return `seen ${Math.max(1, minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `seen ${hours} h ago`;
  return `seen ${Math.max(1, Math.round(hours / 24))} d ago`;
}

export function FriendsPanel({
  social,
  invited,
  onInvite,
  onClose,
}: {
  social: Social;
  invited: string[];
  onInvite?: (name: string) => void;
  /** Show a close button; used when the panel is docked instead of inlined. */
  onClose?: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyRequest, setBusyRequest] = useState<string | null>(null);
  const [openThread, setOpenThread] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmBlock, setConfirmBlock] = useState<string | null>(null);
  /** Seconds left on the local echo of the 30 second request wait. */
  const [cooldown, setCooldown] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // The presence label must age while the panel stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1_000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    const result = await social.addFriend(name);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setName("");
    setNotice(`Request sent to ${result.name}.`);
    setCooldown(30);
  };

  const respond = async (uid: string, accept: boolean) => {
    setError("");
    setNotice("");
    setBusyRequest(uid);
    const result = accept
      ? await social.acceptRequest(uid)
      : await social.declineRequest(uid);
    setBusyRequest(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotice(accept ? "Friend added." : "Request declined.");
  };

  const closeThread = (uid: string | null) => {
    if (uid) social.unwatchThread(uid);
    setOpenThread(null);
    setDraft("");
  };

  const remove = async (uid: string) => {
    setError("");
    setNotice("");
    setBusyRequest(uid);
    const result = await social.removeFriend(uid);
    setBusyRequest(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (openThread === uid) closeThread(uid);
    setNotice("Friend removed.");
  };

  const block = async (uid: string) => {
    setError("");
    setNotice("");
    setBusyRequest(uid);
    const result = await social.blockPlayer(uid);
    setBusyRequest(null);
    setConfirmBlock(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (openThread === uid) closeThread(uid);
    setNotice("Player blocked. Their requests and messages are refused.");
  };

  const unblock = async (uid: string) => {
    setError("");
    setNotice("");
    setBusyRequest(uid);
    const result = await social.unblockPlayer(uid);
    setBusyRequest(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotice("Player unblocked.");
  };

  const friend = social.friends.find((entry) => entry.id === openThread) ?? null;
  const thread = friend ? social.threads[friend.id] ?? [] : [];
  const canAdd = social.service === "ready";
  const offline = social.service === "offline";
  const guest = social.service === "guest" || social.service === "signed-out";

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!friend) return;
    if (social.send(friend.id, draft)) setDraft("");
  };

  return (
    <div className="friends-wrap">
      <section className="friends-panel" aria-label="Friends">
        <header className="friends-head">
          <span>
            <GlimmerMark size={15} /> Friends
          </span>
          <span className="friends-count">
            {social.friends.length} {social.friends.length === 1 ? "friend" : "friends"}
          </span>
          {onClose && (
            <button className="friends-close" onClick={onClose} aria-label="Close friends">
              ×
            </button>
          )}
        </header>

        <form className="friend-add" onSubmit={add}>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={16}
            placeholder="Add by resonance name"
            aria-label="Add a friend by resonance name"
            disabled={guest}
          />
          <button type="submit" disabled={busy || !canAdd || cooldown > 0}>
            {busy ? "…" : cooldown > 0 ? `Wait ${cooldown}s` : "Add"}
          </button>
        </form>

        {guest && (
          <p className="friend-status">Play offline: friends require an account, not a local name.</p>
        )}
        {social.service === "connecting" && (
          <p className="friend-status">Connecting to the friend service…</p>
        )}
        {offline && (
          <p className="friend-status offline">Friend service offline. Retrying quietly.</p>
        )}
        {error && <p className="friend-error">{error}</p>}
        {notice && <p className="friend-notice">{notice}</p>}

        {social.requests.length > 0 && (
          <div className="friend-requests">
            <p className="friend-requests-head">Requests</p>
            {social.requests.map((request) => (
              <div key={request.id} className="friend-request">
                <span className="friend-avatar">{request.name.slice(0, 1).toUpperCase()}</span>
                <span className="friend-body">
                  <b>{request.name}</b>
                  <small>wants to join your constellation</small>
                </span>
                <span className="friend-actions">
                  <button
                    className="friend-action"
                    disabled={busyRequest === request.id}
                    onClick={() => void respond(request.id, true)}
                  >
                    Accept
                  </button>
                  <button
                    className="friend-action quiet"
                    disabled={busyRequest === request.id}
                    onClick={() => void respond(request.id, false)}
                    aria-label={`Decline ${request.name}`}
                  >
                    ×
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="friend-list">
          {social.friends.length === 0 && (
            <p className="friend-empty">
              No allies yet. Add an account by its exact resonance name; a request arrives before
              anyone joins your list.
            </p>
          )}
          {social.friends.map((entry) => {
            const invitedAlready = invited.includes(entry.name);
            const confirming = confirmBlock === entry.id;
            return (
              <div key={entry.id} className="friend-row">
                <span className="friend-avatar">{entry.name.slice(0, 1).toUpperCase()}</span>
                <span className="friend-body">
                  <b>{entry.name}</b>
                  <small>
                    <i className="friend-account-dot" /> {seenLabel(entry.lastSeen, now)}
                  </small>
                </span>
                <span className="friend-actions">
                  {confirming ? (
                    <>
                      <button
                        className="friend-action"
                        disabled={busyRequest === entry.id}
                        onClick={() => void block(entry.id)}
                      >
                        Block {entry.name}
                      </button>
                      <button
                        className="friend-action quiet"
                        onClick={() => setConfirmBlock(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="friend-action"
                        onClick={() => {
                          if (openThread === entry.id) {
                            closeThread(entry.id);
                            return;
                          }
                          if (openThread) social.unwatchThread(openThread);
                          setOpenThread(entry.id);
                          setDraft("");
                          social.watchThread(entry.id);
                        }}
                      >
                        Chat
                      </button>
                      {onInvite && (
                        <button
                          className={`friend-action ${invitedAlready ? "invited" : ""}`}
                          onClick={() => onInvite(entry.name)}
                        >
                          {invitedAlready ? "Invited" : "Invite"}
                        </button>
                      )}
                      <button
                        className="friend-action quiet"
                        disabled={busyRequest === entry.id}
                        onClick={() => void remove(entry.id)}
                        aria-label={`Remove ${entry.name}`}
                      >
                        ×
                      </button>
                      <button
                        className="friend-action quiet"
                        disabled={busyRequest === entry.id}
                        onClick={() => setConfirmBlock(entry.id)}
                        aria-label={`Block ${entry.name}`}
                      >
                        Block
                      </button>
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {social.blocked.length > 0 && (
          <div className="friend-requests">
            <p className="friend-requests-head">Blocked · {social.blocked.length}</p>
            {social.blocked.map((entry) => (
              <div key={entry.id} className="friend-request">
                <span className="friend-body">
                  <b>{entry.name}</b>
                  <small>requests and messages are refused</small>
                </span>
                <span className="friend-actions">
                  <button
                    className="friend-action quiet"
                    disabled={busyRequest === entry.id}
                    onClick={() => void unblock(entry.id)}
                    aria-label={`Unblock ${entry.name}`}
                  >
                    Unblock
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}

        <p className="friend-note">
          Friends are real accounts. Messages are saved to your account and shared with that friend
          only.
        </p>
      </section>

      {friend && (
        <section className="chat-widget" aria-label={`Chat with ${friend.name}`}>
          <header>
            <span
              className={`chat-presence ${seenLabel(friend.lastSeen, now) === "online" ? "on" : "off"}`}
            >
              {seenLabel(friend.lastSeen, now)}
            </span>
            <b>{friend.name}</b>
            <button onClick={() => closeThread(friend.id)} aria-label="Close chat">
              ×
            </button>
          </header>
          <div className="chat-log">
            {thread.length === 0 && <p className="chat-empty">Say hello to {friend.name}.</p>}
            {thread.map((message) => (
              <p key={message.id} className={`chat-message ${message.from}`}>
                {message.text}
              </p>
            ))}
          </div>
          <form className="chat-form" onSubmit={send}>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={240}
              placeholder="Write a message…"
              aria-label="Message"
            />
            <button type="submit">Send</button>
          </form>
        </section>
      )}
    </div>
  );
}
