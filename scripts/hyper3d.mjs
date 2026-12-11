#!/usr/bin/env node
/**
 * Hyper3D (Rodin) pipeline for Glimmerfall Arena.
 *
 *   node scripts/hyper3d.mjs generate --all
 *   node scripts/hyper3d.mjs rig --all
 *   node scripts/hyper3d.mjs status
 *
 * Every entry in MODELS goes through image-to-3D on an isolated reference then
 * onto a preset skeleton with a small stock clip set, and lands in
 * `public/models/entities/<id>.glb`. Progress lives in
 * `work/hyper3d/state.json`, so a slow task never restarts from scratch.
 *
 * The key is read from `.env.local` (RODIN_API_KEY) and never bundled.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://api.hyper3d.com/api/v2";
const STATE_PATH = path.join(ROOT, "work/hyper3d/state.json");
const DEADLINE = 22 * 60 * 1000;

/** Stock clips: idle, walk, run, attack, death. */
const HUMANOID = {
  bone: "human",
  clips: ["human_000090", "human_000089", "human_000067", "human_000004", "human_000011"],
};
const HUMANOID_CASTER = {
  bone: "human",
  clips: ["human_000090", "human_000089", "human_000067", "human_000064", "human_000011"],
};
const QUADRUPED = {
  bone: "quadruped",
  clips: ["canine_000001", "canine_000023", "canine_000031", "canine_000011", "canine_000016"],
};

const MODELS = {
  vanguard: {
    image: "solari-vanguard-3d-ref.jpg",
    ...HUMANOID,
    prompt:
      "A single heroic male knight in polished gold and black plate armour with a sunburst chest emblem, " +
      "amber cape, brown leather belt and greaves, holding a long ornate golden broadsword. Standing A-pose, " +
      "full body, no scenery, game character.",
  },
  courier: {
    image: "emberwing-courier-3d-ref.jpg",
    ...HUMANOID_CASTER,
    prompt:
      "A single winged courier mage in gold-etched armour with a winged helmet, large amber feathered wings, " +
      "dark red leather coat, gold greaves, holding a slender staff with a glowing ember orb. Standing A-pose, " +
      "full body, no scenery, game character.",
  },
  seraph: {
    image: "citadel-seraph-3d-ref.jpg",
    ...HUMANOID_CASTER,
    prompt:
      "A single seraph in ivory and gold plate armour with four large white and gold feathered wings, a glowing " +
      "golden halo, sun-disc chest emblem and long ivory robe. Standing A-pose, full body, no scenery, game character.",
  },
  nightfall: {
    image: "nightfall-king-3d-ref.jpg",
    ...HUMANOID,
    prompt:
      "A single skeletal king with a bare bone skull, tall silver crown, high-collared black and violet robe, " +
      "layered silver pauldrons, chain necklace with a moon medallion, holding a long dark curved blade. " +
      "Standing A-pose, full body, no scenery, game character.",
  },
  "solari-legionnaire": {
    ...HUMANOID,
    minion: true,
    image: "solari-legionnaire-portrait.jpg",
    prompt:
      "A single legionary in weathered gold plate armour with a sunburst chest emblem, a red horsehair crest on " +
      "his helmet, a crimson cape, layered leather skirt, a long spear in the right hand and a large tower shield " +
      "with a glowing sun boss in the left. Standing upright, full body, one character only, no scenery.",
  },
  "umbri-thrall": {
    ...HUMANOID_CASTER,
    minion: true,
    image: "umbri-thrall-portrait.jpg",
    prompt:
      "A single gaunt hooded seer in tattered black and deep violet funeral robes, a smooth bone-white porcelain " +
      "mask, both arms raised with long clawed fingers, a chained silver censer hanging from one wrist, wisps of " +
      "violet spectral smoke. Standing upright, full body, one character only, no scenery.",
  },
  "gilded-pegasus": {
    ...HUMANOID_CASTER,
    image: "gilded-pegasus-portrait.jpg",
    prompt:
      "A single winged humanoid herald in white and gold robes with polished gold pauldrons, very large white " +
      "feathered wings with gold tips, long silver hair, a circlet of small golden stars, holding a spear of warm " +
      "light. Standing upright, full body, one character only, no scenery.",
  },
  "void-stalker": {
    ...HUMANOID,
    image: "void-stalker-portrait.jpg",
    prompt:
      "A single lithe assassin in teal-black wrapped cloth with a torn hood, a smooth faceless dark helm with one " +
      "glowing cyan slit, both arms low and apart holding two curved daggers, floating shards of broken glass " +
      "around the shoulders. Standing upright, full body, one character only, no scenery.",
  },
};

const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadKey() {
  if (process.env.RODIN_API_KEY) return process.env.RODIN_API_KEY;
  const env = await fs.readFile(path.join(ROOT, ".env.local"), "utf8");
  const line = env.split("\n").find((entry) => entry.startsWith("RODIN_API_KEY="));
  if (!line) throw new Error("RODIN_API_KEY missing from .env.local");
  return line.slice("RODIN_API_KEY=".length).trim();
}

async function readState() {
  try {
    return JSON.parse(await fs.readFile(STATE_PATH, "utf8"));
  } catch {
    return {};
  }
}

async function writeState(state) {
  await fs.mkdir(path.dirname(STATE_PATH), { recursive: true });
  await fs.writeFile(STATE_PATH, JSON.stringify(state, null, 2));
}

async function request(url, { method = "GET", headers = {}, body, auth } = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${auth}`, ...headers },
        body,
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      log(`network hiccup (${error.message}), retrying`);
      await sleep(4000);
      continue;
    }
    if (response.status === 429) {
      const wait = Number(response.headers.get("Retry-After") ?? 5);
      log(`throttled, waiting ${wait}s`);
      await sleep(wait * 1000);
      continue;
    }
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    if (!response.ok) throw new Error(`${url} -> ${response.status} ${text.slice(0, 400)}`);
    return json;
  }
  throw new Error(`${url} kept failing`);
}

async function waitForTask(subscriptionKey, auth, label) {
  const started = Date.now();
  let delay = 5000;
  for (;;) {
    if (Date.now() - started > DEADLINE) throw new Error(`${label} timed out`);
    await sleep(delay);
    const status = await request(`${BASE}/status`, {
      method: "POST",
      auth,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription_key: subscriptionKey }),
    });
    const states = (status.jobs ?? []).map((job) => job.status);
    if (states.includes("Failed")) {
      throw new Error(`${label} failed: ${JSON.stringify(status).slice(0, 400)}`);
    }
    if (states.length && states.every((state) => state === "Done")) return;
    log(`${label}: ${states.join(",") || "waiting"}`);
    delay = Math.min(delay + 5000, 30000);
  }
}

async function downloadGlb(taskUuid, auth, destination) {
  const files = await request(`${BASE}/download`, {
    method: "POST",
    auth,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task_uuid: taskUuid }),
  });
  const list = files.list ?? [];
  const glb = list.find((entry) => /\.glb$/i.test(entry.name)) ?? list[0];
  if (!glb?.url) throw new Error(`no GLB in download list: ${JSON.stringify(files).slice(0, 300)}`);
  const response = await fetch(glb.url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`GLB download failed ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, buffer);
  log(`saved ${path.relative(ROOT, destination)} (${(buffer.length / 1048576).toFixed(1)} MB)`);
}

async function stageGenerate(id, auth, state, force) {
  const config = MODELS[id];
  const entry = (state[id] ??= {});
  if (entry.raw && !force) {
    log(`${id}: generation already downloaded`);
    return;
  }
  if (force || !entry.genSub) {
    const imagePath = path.join(ROOT, "public/images/entities/3d", config.image ?? `${id}-3d-ref.jpg`);
    const image = await fs.readFile(imagePath);
    const form = new FormData();
    form.append("images", new Blob([image], { type: "image/jpeg" }), path.basename(imagePath));
    form.append("prompt", config.prompt);
    form.append("tier", process.env.RODIN_TIER ?? "Gen-2.5-Low");
    form.append("mesh_mode", "Raw");
    form.append("quality", process.env.RODIN_QUALITY ?? "medium");
    form.append("geometry_file_format", "glb");
    form.append("material", "PBR");
    log(`${id}: submitting generation`);
    const task = await request(`${BASE}/rodin`, { method: "POST", auth, body: form });
    if (task.error || !task.uuid) throw new Error(`generation rejected: ${JSON.stringify(task)}`);
    entry.genUuid = task.uuid;
    entry.genSub = task.jobs.subscription_key;
    delete entry.raw;
    delete entry.rigged;
    await writeState(state);
    log(`${id}: generation ${task.uuid} (credits ${task.consumed ?? "?"})`);
  }
  await waitForTask(entry.genSub, auth, `${id} generation`);
  const raw = path.join(ROOT, "work/hyper3d", `${id}-raw.glb`);
  await downloadGlb(entry.genUuid, auth, raw);
  entry.raw = raw;
  await writeState(state);
}

async function stageRig(id, auth, state, force) {
  const config = MODELS[id];
  const entry = state[id];
  if (!entry?.genUuid) throw new Error(`${id}: run the generate stage first`);
  const target = path.join(ROOT, "public/models/entities", `${id}.glb`);
  if (entry.rigged && !force) {
    log(`${id}: already rigged at ${path.relative(ROOT, target)}`);
    return;
  }
  if (force || !entry.rigSub) {
    const form = new FormData();
    form.append("asset_id", entry.genUuid);
    form.append("bone_template", config.bone);
    form.append("geometry_file_format", "glb");
    form.append("in_place", "true");
    for (const clip of config.clips) form.append("animation_preset", clip);
    log(`${id}: submitting rigging (${config.bone})`);
    const task = await request(`${BASE}/rigging`, { method: "POST", auth, body: form });
    if (task.error || !task.uuid) throw new Error(`rigging rejected: ${JSON.stringify(task)}`);
    entry.rigUuid = task.uuid;
    entry.rigSub = task.jobs.subscription_key;
    await writeState(state);
    log(`${id}: rigging ${task.uuid} (credits ${task.consumed ?? "?"})`);
  }
  await waitForTask(entry.rigSub, auth, `${id} rigging`);
  await downloadGlb(entry.rigUuid, auth, target);
  entry.rigged = target;
  await writeState(state);
}

const args = process.argv.slice(2);
const stage = args.find((arg) => !arg.startsWith("--")) ?? "status";
const heroIndex = args.indexOf("--hero");
const modelIndex = args.indexOf("--model");
const pick = modelIndex >= 0 ? args[modelIndex + 1] : heroIndex >= 0 ? args[heroIndex + 1] : null;
const force = args.includes("--force");
const queue = pick ? [pick] : Object.keys(MODELS);
if (pick && !MODELS[pick]) throw new Error(`unknown model ${pick}`);

const auth = await loadKey();
const state = await readState();

if (stage === "status") {
  for (const [id, entry] of Object.entries(state)) {
    log(`${id}: gen=${entry.genUuid ?? "-"} rig=${entry.rigUuid ?? "-"} raw=${Boolean(entry.raw)} glb=${Boolean(entry.rigged)}`);
  }
  process.exit(0);
}

async function run(id) {
  try {
    if (stage === "generate") await stageGenerate(id, auth, state, force);
    else if (stage === "rig") await stageRig(id, auth, state, force);
    else throw new Error(`unknown stage "${stage}" (use generate, rig or status)`);
  } catch (error) {
    log(`${id}: FAILED ${error.message}`);
    process.exitCode = 1;
  }
}

await Promise.all(queue.map((id) => run(id)));
