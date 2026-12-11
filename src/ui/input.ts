/**
 * Global shortcuts must never eat characters typed into a field. The guard is
 * intentionally duck-typed so it also works for synthetic events and tests.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element !== "object") return false;
  const tag = typeof element.tagName === "string" ? element.tagName.toUpperCase() : "";
  return (
    element.isContentEditable === true ||
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT"
  );
}
