/**
 * Music for the client: the lobby, the choosing and the battle each own a
 * rotation. A rotation is shuffled, played in order and reshuffled when it
 * runs out, so a scene with more than one track never repeats back to back.
 *
 * Browsers refuse playback before a gesture. Instead of failing silently, the
 * module keeps the desired track loaded and retries on the next pointer or
 * keyboard event, which is why the lobby track starts as soon as anything is
 * clicked rather than only after a round trip through the selector.
 *
 * The clock is driven by a small ticker reading the element itself rather than
 * by `timeupdate` alone: browsers throttle that event, so a player bound to it
 * can freeze mid-track while the audio keeps going.
 */

export type MusicScene = "lobby" | "select" | "battle";

export interface Track {
  id: string;
  title: string;
  scene: MusicScene;
  src: string;
  /** printed length, used before the file reports its own duration */
  length: string;
  note: string;
}

export const TRACKS: Track[] = [
  {
    id: "before-the-road",
    title: "Before the Road",
    scene: "lobby",
    src: "/before-the-road.mp3",
    length: "1:30",
    note: "felt piano · slow-burning",
  },
  {
    id: "lantern-ward",
    title: "Lantern Ward",
    scene: "lobby",
    src: "/lantern-ward.mp3",
    length: "2:48",
    note: "harp · waiting at the gate",
  },
  {
    id: "the-long-quiet",
    title: "The Long Quiet",
    scene: "lobby",
    src: "/the-long-quiet.mp3",
    length: "2:59",
    note: "bowed bass · 60 BPM",
  },
  {
    id: "the-choosing",
    title: "The Choosing",
    scene: "select",
    src: "/the-choosing.mp3",
    length: "1:20",
    note: "solo cello · reverent",
  },
  {
    id: "names-in-ash",
    title: "Names in Ash",
    scene: "select",
    src: "/names-in-ash.mp3",
    length: "2:58",
    note: "bronze and choir · 56 BPM",
  },
  {
    id: "the-constellation",
    title: "The Constellation",
    scene: "select",
    src: "/the-constellation.mp3",
    length: "3:00",
    note: "celesta and drone · 64 BPM",
  },
  {
    id: "the-sundered-road",
    title: "The Sundered Road",
    scene: "battle",
    src: "/the-sundered-road.mp3",
    length: "2:00",
    note: "frame drums · 6/8",
  },
  {
    id: "gold-and-violet",
    title: "Gold and Violet",
    scene: "battle",
    src: "/gold-and-violet.mp3",
    length: "2:48",
    note: "frame drums · 104 BPM",
  },
  {
    id: "nexus-breach",
    title: "Nexus Breach",
    scene: "battle",
    src: "/nexus-breach.mp3",
    length: "2:59",
    note: "driving toms · 116 BPM",
  },
];

export const SCENE_LABEL: Record<MusicScene, string> = {
  lobby: "Lobby",
  select: "Entity select",
  battle: "Battle",
};

export interface MusicState {
  enabled: boolean;
  volume: number;
  scene: MusicScene;
  trackId: string | null;
  playing: boolean;
  /** true when a browser refused the start and is waiting for a gesture */
  blocked: boolean;
  position: number;
  duration: number;
  queue: string[];
  index: number;
}

let audio: HTMLAudioElement | null = null;
let state: MusicState = {
  enabled: true,
  volume: 0.35,
  scene: "lobby",
  trackId: null,
  playing: false,
  blocked: false,
  position: 0,
  duration: 0,
  queue: [],
  index: 0,
};

/** The user pressed pause; gestures must not undo that. */
let userPaused = false;
/** Bumped on every load so a superseded play() rejection cannot set `blocked`. */
let generation = 0;
/** Consecutive load failures, bounded so a dead catalogue cannot loop. */
let failures = 0;
let ticker: ReturnType<typeof setInterval> | null = null;
/** Warm files kept in the HTTP cache so a track change starts on the frame. */
const preloaded = new Map<string, HTMLAudioElement>();

const listeners = new Set<() => void>();

function emit(patch: Partial<MusicState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function getMusicState(): MusicState {
  return state;
}

export function subscribeMusic(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function trackById(id: string | null): Track | null {
  return TRACKS.find((track) => track.id === id) ?? null;
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [out[index], out[swap]] = [out[swap], out[index]];
  }
  return out;
}

/** A shuffled rotation for the scene, avoiding an immediate repeat. */
function rotationFor(scene: MusicScene, avoid: string | null): string[] {
  const ids = shuffle(
    TRACKS.filter((track) => track.scene === scene).map((track) => track.id),
  );
  if (ids.length > 1 && ids[0] === avoid) {
    const swap = 1 + Math.floor(Math.random() * (ids.length - 1));
    [ids[0], ids[swap]] = [ids[swap], ids[0]];
  }
  return ids;
}

/** "2:48" → 168, so a track has a length before metadata arrives. */
function printedLength(text: string): number {
  const [minutes, seconds] = text.split(":").map(Number);
  return (minutes || 0) * 60 + (seconds || 0);
}

function knownDuration(): number {
  if (audio && Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
  const track = trackById(state.trackId);
  return track ? printedLength(track.length) : 0;
}

function absolute(src: string): string {
  const base = typeof window !== "undefined" ? window.location.href : "http://localhost/";
  try {
    return new URL(src, base).href;
  } catch {
    return src;
  }
}

/**
 * Fetches a track ahead of time. The hosting cache marks MP3s immutable, so
 * the next load() hits memory instead of waiting on the network, which is what
 * made the previous song switch feel sluggish.
 */
function prefetch(id: string): void {
  if (typeof window === "undefined" || preloaded.has(id)) return;
  const track = trackById(id);
  if (!track) return;
  try {
    const el = new Audio();
    el.preload = "auto";
    el.src = absolute(track.src);
    el.load();
    preloaded.set(id, el);
  } catch {
    return;
  }
  // Four warm files is plenty for one screen's rotation; drop the oldest.
  while (preloaded.size > 4) {
    const oldest = preloaded.keys().next().value;
    if (!oldest || oldest === state.trackId || oldest === id) break;
    const dead = preloaded.get(oldest);
    if (dead) dead.src = "";
    preloaded.delete(oldest);
  }
}

/** Length of the crossfade between two tracks, in milliseconds. */
const FADE_MS = 400;
const REDUCED_FADE_MS = 100;
/** The running volume fade, so a second scene change cancels the first. */
let fadeTimer: ReturnType<typeof setInterval> | null = null;

function reducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function stopFade(): void {
  if (fadeTimer === null) return;
  clearInterval(fadeTimer);
  fadeTimer = null;
}

/**
 * Slides the element volume to `target`. The element owns the gain, so a scene
 * change can hand over in silence without a second audio node or a click.
 */
function fadeTo(target: number, ms: number, done?: () => void): void {
  stopFade();
  const el = audio;
  if (!el || ms <= 0) {
    if (el) el.volume = target;
    done?.();
    return;
  }
  const from = el.volume;
  const startedAt = Date.now();
  fadeTimer = setInterval(() => {
    const current = audio;
    if (!current) {
      stopFade();
      return;
    }
    const progress = Math.min(1, (Date.now() - startedAt) / ms);
    current.volume = from + (target - from) * progress;
    if (progress >= 1) {
      stopFade();
      done?.();
    }
  }, 25);
}

function startTicker(): void {
  if (ticker !== null) return;
  ticker = setInterval(syncClock, 250);
}

function stopTicker(): void {
  if (ticker === null) return;
  clearInterval(ticker);
  ticker = null;
}

/** Reads the element directly, so the readout cannot drift from the audio. */
function syncClock(): void {
  if (!audio) return;
  const position = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0;
  const duration = knownDuration();
  const playing = !audio.paused;
  const settled =
    Math.abs(position - state.position) < 0.15 &&
    duration === state.duration &&
    playing === state.playing;
  if (settled) return;
  emit({ position, duration, playing, blocked: playing ? false : state.blocked });
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const el = new Audio();
  el.preload = "auto";
  el.volume = state.volume;
  el.loop = false;
  el.addEventListener("timeupdate", syncClock);
  el.addEventListener("durationchange", syncClock);
  el.addEventListener("loadedmetadata", syncClock);
  el.addEventListener("play", () => {
    failures = 0;
    startTicker();
    emit({ playing: true, blocked: false });
  });
  el.addEventListener("pause", () => {
    // A source swap can deliver the old track's pause after the new one has
    // already started; only trust the element's current state.
    if (el.ended || !el.paused) return;
    stopTicker();
    emit({ playing: false });
  });
  el.addEventListener("ended", () => next());
  el.addEventListener("error", () => {
    // A missing export should not stall the rotation: skip to the next one.
    failures += 1;
    if (failures <= Math.max(1, state.queue.length)) {
      next();
    } else {
      stopTicker();
      emit({ playing: false, blocked: false });
    }
  });
  audio = el;
  return el;
}

function start(): void {
  if (!state.enabled || !state.trackId) return;
  const el = audio ?? element();
  const token = generation;
  startTicker();
  let attempt: Promise<void>;
  try {
    attempt = el.play();
  } catch {
    stopTicker();
    emit({ blocked: true, playing: false });
    return;
  }
  if (!attempt || typeof attempt.then !== "function") return;
  void attempt.then(
    () => {
      if (token !== generation) return;
      emit({ playing: true, blocked: false });
    },
    (error: unknown) => {
      // A newer load already owns the element; its own play() decides.
      if (token !== generation) return;
      if ((error as { name?: string } | null)?.name === "AbortError") return;
      stopTicker();
      emit({ blocked: true, playing: false });
    },
  );
}

function load(id: string, autoplay: boolean): void {
  const track = trackById(id);
  if (!track) return;
  const el = element();
  generation += 1;
  const source = absolute(track.src);
  const changing = el.src !== source;
  // A hard source swap cuts the old track mid-note. When one is already
  // playing, drop the volume first, swap in silence, then fade the new one in.
  const fade = changing && !el.paused ? (reducedMotion() ? REDUCED_FADE_MS : FADE_MS) : 0;

  const begin = () => {
    if (changing) {
      el.src = source;
      el.load();
    } else {
      try {
        el.currentTime = 0;
      } catch {
        // Not seekable until metadata lands; the source is already correct.
      }
    }
    userPaused = !autoplay;
    // After a source swap the element has no metadata yet, so the printed
    // length stands in until `durationchange` reports the real one.
    emit({
      trackId: id,
      position: 0,
      duration: changing ? printedLength(track.length) : knownDuration(),
      blocked: false,
    });
    // Warm whatever plays next while this one is already on its way.
    const upcoming = state.queue[(state.index + 1) % Math.max(1, state.queue.length)];
    if (upcoming && upcoming !== id) prefetch(upcoming);
    if (autoplay) {
      start();
      // Back to the saved volume, from the silence the fade left behind.
      fadeTo(state.volume, fade);
    } else {
      el.pause();
      stopTicker();
      el.volume = state.volume;
    }
  };

  if (fade > 0) {
    // Announce the new track at once: the readout changes while the old one
    // fades out, instead of showing the previous title for the whole fade.
    stopTicker();
    emit({
      trackId: id,
      position: 0,
      duration: printedLength(track.length),
      blocked: false,
    });
    fadeTo(0, fade, begin);
  } else {
    begin();
  }
}

function resume(): void {
  if (!state.enabled || !state.trackId || userPaused) return;
  const el = audio;
  if (!el || !el.paused) return;
  start();
}

// Any gesture can be the one that unlocks audio; while something plays these
// handlers are a cheap no-op.
if (typeof window !== "undefined") {
  const retry = () => {
    if (!state.enabled || !state.trackId || !audio || userPaused) return;
    if (!audio.paused) return;
    start();
  };
  for (const type of ["pointerdown", "keydown", "touchstart"] as const) {
    window.addEventListener(type, retry, { capture: true, passive: true });
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        retry();
        return;
      }
      // A hidden tab must not keep streaming: on a tablet that costs battery
      // and data. `userPaused` stays false, so the next event starts it again.
      if (audio && !audio.paused) audio.pause();
    });
  }
}

export function configureMusic(nextEnabled: boolean, nextVolume: number): void {
  const volume = Number.isFinite(nextVolume)
    ? Math.min(1, Math.max(0, nextVolume))
    : state.volume;
  const wasEnabled = state.enabled;
  emit({ enabled: nextEnabled, volume });
  // An explicit volume change wins over a fade that is still running.
  stopFade();
  if (audio) audio.volume = volume;
  if (!nextEnabled) {
    audio?.pause();
    stopTicker();
    emit({ playing: false });
    return;
  }
  // Turning music back on in settings is an explicit request to hear it.
  if (!wasEnabled) userPaused = false;
  resume();
}

/** Start (or keep) the rotation that belongs to a screen. */
export function playScene(scene: MusicScene): void {
  if (state.scene === scene && state.trackId) {
    resume();
    return;
  }
  const queue = rotationFor(scene, state.trackId);
  const first = queue[0] ?? null;
  userPaused = false;
  emit({
    scene,
    queue,
    index: 0,
    trackId: first,
    position: 0,
    duration: 0,
    blocked: false,
  });
  // Only the track about to play is warmed here; `load` warms the one after
  // it, so the rest of the rotation waits until it is needed.
  if (first) {
    prefetch(first);
    load(first, true);
  }
}

export function next(): void {
  const queue = state.queue.length > 0 ? state.queue : state.trackId ? [state.trackId] : [];
  if (queue.length === 0) return;
  if (queue.length === 1) {
    emit({ index: 0 });
    load(queue[0], true);
    return;
  }
  const index = (state.index + 1) % queue.length;
  emit({ index });
  load(queue[index], true);
}

export function previous(): void {
  if (audio && audio.currentTime > 3) {
    seek(0);
    return;
  }
  const queue = state.queue.length > 0 ? state.queue : state.trackId ? [state.trackId] : [];
  if (queue.length === 0) return;
  if (queue.length === 1) {
    emit({ index: 0 });
    load(queue[0], true);
    return;
  }
  const index = (state.index - 1 + queue.length) % queue.length;
  emit({ index });
  load(queue[index], true);
}

export function togglePlay(): void {
  if (!state.trackId) return;
  const el = element();
  if (!el.paused) {
    userPaused = true;
    el.pause();
    stopTicker();
    emit({ playing: false });
    return;
  }
  userPaused = false;
  start();
}

export function seek(seconds: number): void {
  if (!audio) return;
  const duration = knownDuration();
  const target = Math.max(0, Math.min(seconds, duration || seconds));
  try {
    audio.currentTime = target;
  } catch {
    return;
  }
  emit({ position: target, duration });
}

export function setVolume(volume: number): void {
  configureMusic(state.enabled, volume);
}

/** Play one track now; it joins the rotation if it is not already in it. */
export function selectTrack(id: string): void {
  if (!trackById(id)) return;
  if (state.queue.includes(id)) {
    emit({ index: state.queue.indexOf(id) });
  } else {
    emit({ queue: [id, ...state.queue], index: 0 });
  }
  userPaused = false;
  load(id, true);
}

/** Reshuffle the current rotation, keeping the playing track first. */
export function shuffleQueue(): void {
  if (!state.trackId) return;
  const rest = shuffle(state.queue.filter((id) => id !== state.trackId));
  emit({ queue: [state.trackId, ...rest], index: 0 });
}

/**
 * Starts the client's music as early as the document allows. Browsers that
 * refuse playback before a gesture simply land in the blocked state, which the
 * first pointer or key event clears.
 */
export function primeMusic(): void {
  if (state.trackId) return;
  playScene("lobby");
}

export function stopMusic(): void {
  generation += 1;
  stopTicker();
  stopFade();
  audio?.pause();
  if (audio) audio.volume = state.volume;
  userPaused = true;
  emit({ trackId: null, playing: false, blocked: false, position: 0, duration: 0, queue: [], index: 0 });
}

// The client opens with music already trying to play, not two effects later.
if (typeof window !== "undefined") primeMusic();
