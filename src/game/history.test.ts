import { beforeEach, describe, expect, it } from "vitest";
import { HISTORY_KEY, HISTORY_LIMIT, addResult, loadHistory, type MatchResult } from "./history";

/** The tests run in node, so the module gets a small storage of its own. */
class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  clear(): void {
    this.data.clear();
  }
}

function result(overrides: Partial<MatchResult> = {}): MatchResult {
  return {
    mode: "solo",
    map: "sundered",
    entity: "vanguard",
    win: true,
    kills: 4,
    deaths: 2,
    seconds: 640,
    at: 1_700_000_000_000,
    ...overrides,
  };
}

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});

describe("match history", () => {
  it("keeps the newest result first", () => {
    addResult(result({ at: 1 }));
    const list = addResult(result({ at: 2, win: false }));
    expect(list[0].at).toBe(2);
    expect(list[1].at).toBe(1);
  });

  it("stops at the limit and drops the oldest", () => {
    for (let index = 0; index < HISTORY_LIMIT + 3; index += 1) {
      addResult(result({ at: index }));
    }
    const list = loadHistory();
    expect(list).toHaveLength(HISTORY_LIMIT);
    expect(list[0].at).toBe(HISTORY_LIMIT + 2);
    expect(list[list.length - 1].at).toBe(3);
  });

  it("ignores a corrupt or foreign value", () => {
    localStorage.setItem(HISTORY_KEY, "{not json");
    expect(loadHistory()).toEqual([]);
    localStorage.setItem(HISTORY_KEY, JSON.stringify([{ mode: "solo" }, result()]));
    expect(loadHistory()).toHaveLength(1);
  });

  it("survives storage being blocked", () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    };
    expect(loadHistory()).toEqual([]);
    expect(addResult(result())).toHaveLength(1);
  });
});
