import { describe, expect, it } from "vitest";
import { MAP_ORDER, MAPS } from "../game/config";
import { maxSquadFor, modeAvailable, modeFor, modesForMap, squadSizeFor } from "./modes";
import type { MatchOptions } from "./social";

const queue = (overrides: Partial<MatchOptions> = {}): MatchOptions => ({
  mode: "solo",
  party: [],
  rivals: [],
  fillBots: true,
  ...overrides,
});

describe("arena queues", () => {
  it("gives every arena a duel and a custom room", () => {
    for (const mapId of MAP_ORDER) {
      const ids = modesForMap(mapId).map((entry) => entry.id);
      expect(ids).toContain("solo1v1");
      expect(ids).toContain("custom");
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("keeps 3v3 off the one-lane Glimmergate and ARAM off the wide maps", () => {
    expect(modeAvailable("glimmergate", "solo")).toBe(false);
    expect(modeAvailable("glimmergate", "aram")).toBe(true);
    expect(modeAvailable("sundered", "aram")).toBe(false);
    expect(modeAvailable("duskwater", "aram")).toBe(false);
    expect(modeAvailable("sundered", "solo")).toBe(true);
  });

  it("describes every queue in the arena's own words", () => {
    const sunderedDuel = modeFor("sundered", "solo1v1");
    const duskwaterDuel = modeFor("duskwater", "solo1v1");
    expect(sunderedDuel.title).not.toBe(duskwaterDuel.title);
    for (const mapId of MAP_ORDER) {
      for (const entry of modesForMap(mapId)) {
        expect(entry.label.length).toBeGreaterThan(0);
        expect(entry.note.length).toBeGreaterThan(0);
        expect(entry.cta.length).toBeGreaterThan(0);
        expect(entry.squad).toBeGreaterThanOrEqual(1);
        expect(entry.squad).toBeLessThanOrEqual(maxSquadFor(mapId));
      }
    }
  });

  it("falls back to the arena default when a saved queue does not exist there", () => {
    expect(modeFor("glimmergate", "solo").id).toBe("solo1v1");
  });
});

describe("squad size for a queued match", () => {
  it("fills the arena's squad when bots are on", () => {
    expect(squadSizeFor(queue({ mode: "solo" }), "sundered")).toBe(3);
    expect(squadSizeFor(queue({ mode: "solo" }), "duskwater")).toBe(3);
    expect(squadSizeFor(queue({ mode: "duo", party: ["Amber"] }), "sundered")).toBe(2);
    expect(squadSizeFor(queue({ mode: "aram" }), "glimmergate")).toBe(2);
    expect(squadSizeFor(queue({ mode: "solo1v1" }), "glimmergate")).toBe(1);
  });

  it("never starts more Entities than the arena can hold", () => {
    const fullRoom = queue({ mode: "custom", party: ["Amber", "Brisk"] });
    expect(squadSizeFor(fullRoom, "sundered")).toBe(3);
    expect(squadSizeFor(fullRoom, "glimmergate")).toBe(2);
  });

  it("shrinks to the party when bots are off", () => {
    expect(squadSizeFor(queue({ mode: "solo", fillBots: false }), "sundered")).toBe(1);
    expect(squadSizeFor(queue({ mode: "duo", party: ["Amber"], fillBots: false }), "sundered")).toBe(2);
  });

  it("keeps practice a lone Entity", () => {
    expect(squadSizeFor(queue({ mode: "practice", fillBots: false }), "glimmergate")).toBe(1);
  });

  it("agrees with the map's lane count for the squad queues", () => {
    for (const mapId of MAP_ORDER) {
      for (const entry of modesForMap(mapId)) {
        if (entry.id !== "solo") continue;
        expect(MAPS[mapId].lanes.length).toBeGreaterThanOrEqual(entry.squad);
      }
    }
  });
});
