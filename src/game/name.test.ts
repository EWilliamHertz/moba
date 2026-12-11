import { describe, expect, it } from "vitest";
import { cleanResonanceName } from "./name";

describe("resonance names", () => {
  it("accepts a name and normalises whitespace", () => {
    expect(cleanResonanceName("Sunspire Echo")).toBe("Sunspire Echo");
    expect(cleanResonanceName("  Sunspire   Echo ")).toBe("Sunspire Echo");
    expect(cleanResonanceName("A B C")).toBe("A B C");
    expect(cleanResonanceName("Nightfall_King-7")).toBe("Nightfall_King-7");
  });

  it("rejects bot names and the words the game uses itself", () => {
    expect(cleanResonanceName("Ash Vow")).toBeNull();
    expect(cleanResonanceName("ninefold")).toBeNull();
    expect(cleanResonanceName("Cinder Warden")).toBeNull();
    expect(cleanResonanceName("Bot")).toBeNull();
    expect(cleanResonanceName("admin")).toBeNull();
    expect(cleanResonanceName("System")).toBeNull();
    expect(cleanResonanceName("Glimmerfall")).toBeNull();
    // A name that only contains a reserved word is still a player name.
    expect(cleanResonanceName("Bot Warden")).toBe("Bot Warden");
  });

  it("rejects names that are too short, too long or made of symbols", () => {
    expect(cleanResonanceName("ab")).toBeNull();
    expect(cleanResonanceName("this-name-is-far-too-long")).toBeNull();
    expect(cleanResonanceName("<script>")).toBeNull();
    expect(cleanResonanceName("   ")).toBeNull();
    expect(cleanResonanceName("-Sun")).toBeNull();
  });
});
