import { describe, expect, it } from "vitest";
import { checkFriendCandidate } from "./friendLookup";

const target = {
  uid: "friend-uid",
  name: "Sunspire Echo",
};

function check(overrides: Partial<Parameters<typeof checkFriendCandidate>[0]> = {}) {
  return checkFriendCandidate({
    rawName: "Sunspire Echo",
    selfUid: "self-uid",
    selfName: "My Resonance",
    target,
    alreadyFriends: false,
    ...overrides,
  });
}

describe("friend candidate lookup", () => {
  it("accepts an existing account and preserves spaces", () => {
    expect(check()).toEqual({
      ok: true,
      name: "Sunspire Echo",
      targetUid: "friend-uid",
    });
    expect(check({ rawName: "  Sunspire   Echo " })).toMatchObject({
      ok: true,
      name: "Sunspire Echo",
    });
  });

  it("rejects a name that no account owns", () => {
    expect(check({ target: null })).toEqual({
      ok: false,
      error: "No Entity answers to that resonance name.",
    });
  });

  it("rejects adding your own resonance", () => {
    expect(check({ target: { uid: "self-uid", name: "My Resonance" } })).toEqual({
      ok: false,
      error: "That is your own resonance.",
    });
  });

  it("rejects practice bots and existing friends", () => {
    expect(check({ rawName: "Ash Vow", target: null })).toMatchObject({
      ok: false,
      error: expect.stringContaining("practice bot"),
    });
    expect(check({ alreadyFriends: true })).toMatchObject({
      ok: false,
      error: expect.stringContaining("already on your list"),
    });
  });
});
