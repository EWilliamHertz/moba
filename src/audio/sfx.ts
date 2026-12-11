/**
 * Battle sound effects, synthesised with WebAudio so the client ships no extra
 * files. Every cue is built from oscillators and short noise bursts: a crack
 * for a tower shot, a thud for an impact, a descending saw for a death.
 *
 * Browsers start an AudioContext suspended until a gesture; the module listens
 * for the first pointer or key press and resumes there.
 */

export type SfxCue =
  | "cast"
  | "hit"
  | "minion"
  | "death"
  | "level"
  | "towerDown"
  | "nexus"
  | "victory"
  | "defeat"
  | "buy"
  | "recall"
  | "deny";

/** Minimum seconds between two plays of the same cue. */
const MIN_GAP: Record<SfxCue, number> = {
  cast: 0.06,
  hit: 0.045,
  minion: 0.08,
  death: 0.12,
  level: 0.2,
  towerDown: 0.5,
  nexus: 0.5,
  victory: 2,
  defeat: 2,
  buy: 0.1,
  recall: 0.3,
  deny: 0.25,
};

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
let volume = 0.55;
const lastPlayed = new Map<SfxCue, number>();

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = volume;
    master.connect(context.destination);
  }
  if (context.state === "suspended") {
    void context.resume().catch(() => {
      // Still waiting for a gesture; the next cue will retry.
    });
  }
  return context;
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise) return noise;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < frames; index += 1) data[index] = Math.random() * 2 - 1;
  noise = buffer;
  return buffer;
}

interface ToneOptions {
  type?: OscillatorType;
  from: number;
  to?: number;
  duration: number;
  peak?: number;
  delay?: number;
}

function tone(ctx: AudioContext, out: AudioNode, options: ToneOptions): void {
  const { type = "sine", from, to, duration, peak = 0.25, delay = 0 } = options;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, from), now);
  if (to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
  }
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(env);
  env.connect(out);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

interface NoiseOptions {
  duration: number;
  peak?: number;
  frequency: number;
  q?: number;
  delay?: number;
}

function burst(ctx: AudioContext, out: AudioNode, options: NoiseOptions): void {
  const { duration, peak = 0.2, frequency, q = 0.8, delay = 0 } = options;
  const now = ctx.currentTime + delay;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = frequency;
  band.Q.value = q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  source.connect(band);
  band.connect(env);
  env.connect(out);
  source.start(now);
  source.stop(now + duration + 0.02);
}

/** One synthesised cue. Distance and pan come from the world position. */
export function playCue(
  cue: SfxCue,
  options: { distance?: number; pan?: number } = {},
): void {
  if (!enabled) return;
  const ctx = ensure();
  if (!ctx || !master) return;

  const now = ctx.currentTime;
  if (now - (lastPlayed.get(cue) ?? -Infinity) < MIN_GAP[cue]) return;
  lastPlayed.set(cue, now);

  const distance = Math.max(0, options.distance ?? 0);
  const falloff = Math.max(0.05, 1 - distance / 60);
  const out = ctx.createGain();
  out.gain.value = falloff;
  let sink: AudioNode = out;
  if (typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, options.pan ?? 0));
    out.connect(panner);
    sink = panner;
  }
  sink.connect(master);

  switch (cue) {
    case "cast":
      tone(ctx, sink, { type: "triangle", from: 760, to: 320, duration: 0.22, peak: 0.3 });
      tone(ctx, sink, { type: "sine", from: 1180, to: 520, duration: 0.16, peak: 0.12 });
      burst(ctx, sink, { duration: 0.16, frequency: 2400, peak: 0.08 });
      break;
    case "hit":
      tone(ctx, sink, { type: "sine", from: 190, to: 70, duration: 0.13, peak: 0.34 });
      burst(ctx, sink, { duration: 0.08, frequency: 900, peak: 0.16 });
      break;
    case "minion":
      burst(ctx, sink, { duration: 0.09, frequency: 1600, peak: 0.14 });
      tone(ctx, sink, { type: "triangle", from: 320, to: 150, duration: 0.1, peak: 0.1 });
      break;
    case "death":
      tone(ctx, sink, { type: "sawtooth", from: 220, to: 48, duration: 0.55, peak: 0.26 });
      tone(ctx, sink, { type: "sine", from: 110, to: 40, duration: 0.6, peak: 0.2 });
      burst(ctx, sink, { duration: 0.4, frequency: 400, peak: 0.14 });
      break;
    case "level":
      tone(ctx, sink, { type: "sine", from: 660, duration: 0.16, peak: 0.2 });
      tone(ctx, sink, { type: "sine", from: 990, duration: 0.24, peak: 0.18, delay: 0.09 });
      break;
    case "towerDown":
      tone(ctx, sink, { type: "sawtooth", from: 120, to: 32, duration: 0.95, peak: 0.3 });
      burst(ctx, sink, { duration: 0.8, frequency: 260, peak: 0.2 });
      tone(ctx, sink, { type: "triangle", from: 520, to: 180, duration: 0.8, peak: 0.1 });
      break;
    case "nexus":
      tone(ctx, sink, { type: "sine", from: 140, to: 28, duration: 1.3, peak: 0.34 });
      burst(ctx, sink, { duration: 1, frequency: 200, peak: 0.22 });
      break;
    case "victory":
      for (const [index, note] of [523, 659, 784].entries()) {
        tone(ctx, sink, {
          type: "triangle",
          from: note,
          duration: 0.5,
          peak: 0.16,
          delay: index * 0.14,
        });
      }
      break;
    case "defeat":
      for (const [index, note] of [392, 330, 262].entries()) {
        tone(ctx, sink, {
          type: "triangle",
          from: note,
          duration: 0.55,
          peak: 0.16,
          delay: index * 0.16,
        });
      }
      break;
    case "buy":
      tone(ctx, sink, { type: "triangle", from: 1046, to: 1568, duration: 0.1, peak: 0.14 });
      break;
    case "recall":
      tone(ctx, sink, { type: "sine", from: 420, to: 880, duration: 0.45, peak: 0.16 });
      break;
    case "deny":
      tone(ctx, sink, { type: "sine", from: 150, to: 110, duration: 0.1, peak: 0.16 });
      break;
  }

  window.setTimeout(() => out.disconnect(), 1800);
}

/** A tower fires: sharp crack plus a metallic tail. */
export function playTowerShot(distance = 0): void {
  if (!enabled) return;
  const ctx = ensure();
  if (!ctx || !master) return;

  const now = ctx.currentTime;
  const falloff = Math.max(0.08, 1 - Math.max(0, distance) / 55);
  const out = ctx.createGain();
  out.gain.value = 0.7 * falloff;
  out.connect(master);

  const crack = ctx.createBufferSource();
  crack.buffer = noiseBuffer(ctx);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 760 + Math.random() * 420;
  band.Q.value = 0.8;
  const crackEnv = ctx.createGain();
  crackEnv.gain.setValueAtTime(0.0001, now);
  crackEnv.gain.exponentialRampToValueAtTime(1, now + 0.006);
  crackEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
  crack.connect(band);
  band.connect(crackEnv);
  crackEnv.connect(out);
  crack.start(now);
  crack.stop(now + 0.22);

  const ping = ctx.createOscillator();
  ping.type = "triangle";
  ping.frequency.setValueAtTime(560, now);
  ping.frequency.exponentialRampToValueAtTime(190, now + 0.18);
  const pingEnv = ctx.createGain();
  pingEnv.gain.setValueAtTime(0.0001, now);
  pingEnv.gain.exponentialRampToValueAtTime(0.5, now + 0.01);
  pingEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
  ping.connect(pingEnv);
  pingEnv.connect(out);
  ping.start(now);
  ping.stop(now + 0.28);

  window.setTimeout(() => out.disconnect(), 420);
}

export function configureSfx(nextEnabled: boolean, nextVolume: number): void {
  enabled = nextEnabled;
  volume = Number.isFinite(nextVolume) ? Math.min(1, Math.max(0, nextVolume)) : volume;
  if (master) master.gain.value = volume;
}

if (typeof window !== "undefined") {
  const unlock = () => {
    const ctx = ensure();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => {});
  };
  for (const type of ["pointerdown", "keydown"] as const) {
    window.addEventListener(type, unlock, { capture: true, passive: true });
  }
}
