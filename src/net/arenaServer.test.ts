import { describe, expect, it } from "vitest";
import { arenaHealthUrl, arenaSocketUrl, readPresence } from "./arenaServer";

describe("arena server client", () => {
  it("upgrades an https base to a secure socket", () => {
    expect(arenaSocketUrl("https://arena.example.com")).toBe("wss://arena.example.com/ws");
  });

  it("keeps a plain socket for a local base and drops its path", () => {
    expect(arenaSocketUrl("http://127.0.0.1:8101/")).toBe("ws://127.0.0.1:8101/ws");
    expect(arenaSocketUrl("https://arena.example.com/base/")).toBe(
      "wss://arena.example.com/ws",
    );
  });

  it("builds the health url without a trailing slash", () => {
    expect(arenaHealthUrl("https://arena.example.com/")).toBe(
      "https://arena.example.com/health",
    );
  });

  it("reads a presence frame", () => {
    expect(readPresence('{"t":"presence","arena":"sundered","players":3}')).toBe(3);
    expect(readPresence('{"t":"presence","players":0}')).toBe(0);
  });

  it("ignores frames it does not understand", () => {
    expect(readPresence("not json")).toBeNull();
    expect(readPresence('{"t":"welcome","arenas":[]}')).toBeNull();
    expect(readPresence('{"t":"presence","players":-1}')).toBeNull();
    expect(readPresence('{"t":"presence","players":"3"}')).toBeNull();
    expect(readPresence(42)).toBeNull();
  });
});
