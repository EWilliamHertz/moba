import { describe, expect, it } from "vitest";
import { isTypingTarget } from "./input";

function target(value: Record<string, unknown>): EventTarget {
  return value as unknown as EventTarget;
}

describe("isTypingTarget", () => {
  it("treats inputs, textareas, selects and editable content as typing targets", () => {
    expect(isTypingTarget(target({ tagName: "input" }))).toBe(true);
    expect(isTypingTarget(target({ tagName: "TEXTAREA" }))).toBe(true);
    expect(isTypingTarget(target({ tagName: "select" }))).toBe(true);
    expect(isTypingTarget(target({ isContentEditable: true }))).toBe(true);
  });

  it("lets shortcuts run on the canvas, body and missing targets", () => {
    expect(isTypingTarget(target({ tagName: "CANVAS" }))).toBe(false);
    expect(isTypingTarget(target({ tagName: "BODY" }))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
