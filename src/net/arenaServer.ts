import { useEffect, useState } from "react";

/**
 * The gameplay server on the Oracle box. It answers `/health` and holds one
 * WebSocket at `/ws`, where it reports how many Entities share each arena.
 * Matches are still simulated locally, so this hook only reports whether the
 * server is reachable and how busy the hall is.
 */
export type ArenaServerState = "checking" | "online" | "offline";

export interface ArenaPresence {
  state: ArenaServerState;
  players: number;
  /** The socket URL in use, shown in the lobby tooltip. */
  url: string;
}

const RETRY_START = 2_000;
const RETRY_MAX = 30_000;

/**
 * Served from the Oracle box the arena server is the same origin; a Firebase
 * build points at it with `VITE_ARENA_SERVER`.
 */
export function arenaServerBase(): string {
  const configured = (import.meta.env.VITE_ARENA_SERVER as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window === "undefined") return "";
  return window.location.origin;
}

export function arenaSocketUrl(base: string = arenaServerBase()): string {
  if (!base) return "";
  const url = new URL(base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function arenaHealthUrl(base: string = arenaServerBase()): string {
  if (!base) return "";
  return new URL("/health", base).toString();
}

/** Returns the player count of a `presence` frame, or null for anything else. */
export function readPresence(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const message = data as { t?: unknown; players?: unknown };
  if (message.t !== "presence" || typeof message.players !== "number") return null;
  if (!Number.isFinite(message.players) || message.players < 0) return null;
  return Math.floor(message.players);
}

export function useArenaServer(arena: string, name?: string): ArenaPresence {
  const [presence, setPresence] = useState<ArenaPresence>(() => ({
    state: "checking",
    players: 0,
    url: arenaSocketUrl(),
  }));

  useEffect(() => {
    const url = arenaSocketUrl();
    if (!url || typeof WebSocket === "undefined") {
      setPresence({ state: "offline", players: 0, url });
      return;
    }

    let alive = true;
    let socket: WebSocket | null = null;
    let timer: number | undefined;
    let delay = RETRY_START;

    const connect = () => {
      try {
        socket = new WebSocket(url);
      } catch {
        setPresence({ state: "offline", players: 0, url });
        return;
      }

      socket.onopen = () => {
        delay = RETRY_START;
        setPresence({ state: "online", players: 0, url });
        try {
          const hello: { t: "hello"; arena: string; name?: string } = { t: "hello", arena };
          const label = name?.trim();
          if (label) hello.name = label.slice(0, 32);
          socket?.send(JSON.stringify(hello));
        } catch {
          // The close handler reconnects.
        }
      };

      socket.onmessage = (event) => {
        const players = readPresence(event.data);
        if (players !== null && alive) setPresence({ state: "online", players, url });
      };

      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // Nothing else to do; onclose handles the retry.
        }
      };

      socket.onclose = () => {
        if (!alive) return;
        setPresence({ state: "offline", players: 0, url });
        timer = window.setTimeout(connect, delay);
        delay = Math.min(delay * 2, RETRY_MAX);
      };
    };

    connect();

    return () => {
      alive = false;
      if (timer !== undefined) window.clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // The socket was never opened.
      }
    };
  }, [arena, name]);

  return presence;
}
