import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Enough of HTMLAudioElement for the player to drive the clock and rotation. */
class FakeAudio {
  static instances: FakeAudio[] = [];
  src = "";
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  ended = false;
  preload = "";
  loop = false;
  volume = 1;
  private handlers = new Map<string, Array<() => void>>();

  constructor() {
    FakeAudio.instances.push(this);
  }

  addEventListener(type: string, handler: () => void): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  fire(type: string): void {
    for (const handler of this.handlers.get(type) ?? []) handler();
  }

  load(): void {
    this.currentTime = 0;
    this.duration = Number.NaN;
    this.paused = true;
    this.ended = false;
  }

  play(): Promise<void> {
    this.paused = false;
    // Metadata lands a tick after play(), like a real decode.
    this.duration = 168.96;
    this.fire("play");
    return Promise.resolve();
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.fire("pause");
  }
}

let music: typeof import("./music");

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeAudio.instances = [];
  (globalThis as { Audio?: unknown }).Audio = FakeAudio;
  music = await import("./music");
});

afterEach(() => {
  vi.useRealTimers();
});

function element(): FakeAudio {
  const audio = FakeAudio.instances[0];
  if (!audio) throw new Error("no audio element created");
  return audio;
}

describe("music player", () => {
  it("advances the readout from the element while playing", async () => {
    music.playScene("lobby");
    await Promise.resolve();
    expect(music.getMusicState().playing).toBe(true);

    element().currentTime = 12.4;
    vi.advanceTimersByTime(300);

    expect(music.getMusicState().position).toBeCloseTo(12.4, 1);
    expect(music.getMusicState().duration).toBeGreaterThan(0);
  });

  it("switches to the next track and resets the clock", async () => {
    music.playScene("lobby");
    await Promise.resolve();
    const first = music.getMusicState().trackId;

    music.next();
    await Promise.resolve();

    expect(music.getMusicState().trackId).not.toBe(first);
    expect(music.getMusicState().position).toBe(0);
  });

  it("plays a catalogue track on request, even from another scene", async () => {
    music.playScene("lobby");
    await Promise.resolve();

    music.selectTrack("nexus-breach");
    await Promise.resolve();

    expect(music.getMusicState().trackId).toBe("nexus-breach");
    expect(music.getMusicState().queue).toContain("nexus-breach");
    expect(music.getMusicState().playing).toBe(true);
  });

  it("keeps an explicit pause until the user plays again", async () => {
    music.playScene("lobby");
    await Promise.resolve();

    music.togglePlay();
    expect(music.getMusicState().playing).toBe(false);

    music.playScene("lobby");
    vi.advanceTimersByTime(1000);
    expect(music.getMusicState().playing).toBe(false);

    music.togglePlay();
    await Promise.resolve();
    expect(music.getMusicState().playing).toBe(true);
  });

  it("falls back to the printed length before metadata arrives", async () => {
    music.playScene("lobby");
    const state = music.getMusicState();
    const printed = state.duration;
    expect(printed).toBeGreaterThan(60);
  });
});
