import { describe, expect, it } from "vitest";
import { cleanResonanceName } from "./name";

describe("resonance names", () => {
  it("accepts a name and normalises whitespace", () => {
    expect(cleanResonanceName("Sunspire Echo")).toBe("Sunspire Echo");
    expect(cleanResonanceName("  Sunspire   Echo ")).toBe("Sunspire Echo");
    expect(cleanResonanceName("A B C")).toBe("A B C");
    expect(cleanResonanceName("Nightfall_King-7")).toBe("Nightfall_King-7");
  });

  it("rejects names that are too short, too long or made of symbols", () => {
    expect(cleanResonanceName("ab")).toBeNull();
    expect(cleanResonanceName("this-name-is-far-too-long")).toBeNull();
    expect(cleanResonanceName("<script>")).toBeNull();
    expect(cleanResonanceName("   ")).toBeNull();
    expect(cleanResonanceName("-Sun")).toBeNull();
  });
});
