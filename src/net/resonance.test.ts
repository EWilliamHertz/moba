import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  NameTakenError,
  claimErrorMessage,
  resonanceKey,
  resolveGateState,
  suggestionsFor,
} from "./resonance";

const profile = {
  uid: "account-uid",
  name: "Chosen Echo",
  nameLower: "chosen echo",
};

describe("gate resonance resolution", () => {
  it("uses the account's stored resonance, not a provider display name", () => {
    const providerName = "Gmail Person";
    expect(providerName).not.toBe(profile.name);

    const pendingDeviceName = "Device Echo";
    expect(resolveGateState(profile, pendingDeviceName)).toEqual({
      kind: "profile",
      name: "Chosen Echo",
      pending: "Device Echo",
    });
    expect(resolveGateState(profile, null)).toEqual({
      kind: "profile",
      name: "Chosen Echo",
    });
  });

  it("treats a pending local name as a claim for a new account", () => {
    expect(resolveGateState(null, "  Sunspire   Echo ")).toEqual({
      kind: "claim",
      name: "Sunspire Echo",
    });
    expect(resolveGateState(null, null)).toEqual({ kind: "choose", name: "" });
  });

  it("does not flag a conflict when the device and account names match", () => {
    expect(resolveGateState(profile, "chosen echo")).toEqual({
      kind: "profile",
      name: "Chosen Echo",
    });
  });
});

describe("resonance registry helpers", () => {
  it("normalises the index key without changing display casing", () => {
    expect(resonanceKey("  Sunspire   Echo ")).toBe("sunspire echo");
  });

  it("offers usable alternatives when a name is taken", () => {
    const suggestions = suggestionsFor("Sunspire Echo");
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions).toContain("Sunspire Echo 2");
    for (const suggestion of suggestions) {
      expect(suggestion.length).toBeLessThanOrEqual(16);
    }
  });

  it("reports a taken claim clearly", () => {
    expect(claimErrorMessage("Sunspire Echo", new NameTakenError())).toContain(
      "Sunspire Echo is already claimed",
    );
  });
});

describe("provider-name regression", () => {
  it("keeps the gate from reading Firebase displayName", () => {
    const source = readFileSync(new URL("../ui/EntryGate.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("displayName");
    expect(source).not.toContain("saveResonanceName");
  });
});
