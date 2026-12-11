#!/usr/bin/env node
/**
 * GLIMMERFALL ARENA launcher.
 *
 * /home is a small disk, so source lives here and everything heavy
 * (node_modules, dist) lives in /tmp. `npm run dev|build|test|preview`
 * mirrors the source into the mirror and runs the real command there.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORK = path.resolve(process.env.GLIMMER_WORK || "/tmp/glimmermoba-build");
const CACHE = process.env.npm_config_cache || "/tmp/npm_cache";
const task = process.argv[2] || "dev";

const TASKS = {
  dev: ["vite", "--host", "0.0.0.0", "--port", "5180"],
  preview: ["vite", "preview", "--host", "0.0.0.0", "--port", "4180"],
  build: ["build"],
  test: ["vitest", "run"],
};

if (!TASKS[task]) {
  console.error(`Unknown task "${task}". Use one of: ${Object.keys(TASKS).join(", ")}`);
  process.exit(1);
}

if (path.resolve(process.cwd()) !== WORK) {
  console.log(`== mirroring source to ${WORK}`);
  mkdirSync(WORK, { recursive: true });
  // Clear the mirrored source first: a plain copy merges, so a renamed or
  // deleted file (entityArt.ts -> .tsx) would linger and fail the compiler.
  for (const entry of readdirSync(WORK)) {
    if (entry === "node_modules" || entry === "dist" || entry === ".git") continue;
    rmSync(path.join(WORK, entry), { recursive: true, force: true });
  }
  cpSync(SRC, WORK, {
    recursive: true,
    filter: (from) => !/(\/|\\)(node_modules|dist|\.git)(\/|$)/.test(from),
  });

  if (!existsSync(path.join(WORK, "node_modules"))) {
    console.log(`== installing dependencies (cache: ${CACHE})`);
    const install = spawnSync("npm", ["install", "--no-audit", "--no-fund"], {
      cwd: WORK,
      stdio: "inherit",
      env: { ...process.env, npm_config_cache: CACHE },
    });
    if (install.status !== 0) process.exit(install.status ?? 1);
  }

  const inner = spawnSync(process.execPath, [path.join(WORK, "scripts", "here.mjs"), task], {
    cwd: WORK,
    stdio: "inherit",
    env: { ...process.env, npm_config_cache: CACHE },
  });
  process.exit(inner.status ?? 1);
}

function run(bin, args) {
  const result = spawnSync("npx", ["--no-install", bin, ...args], {
    cwd: WORK,
    stdio: "inherit",
    env: { ...process.env, npm_config_cache: CACHE },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (task === "build") {
  run("tsc", ["--noEmit"]);
  run("vite", ["build"]);
  // The service worker needs the hashed asset names, so stamp it after vite.
  const stamp = spawnSync(process.execPath, [path.join(WORK, "scripts", "sw-manifest.mjs")], {
    cwd: WORK,
    stdio: "inherit",
    env: { ...process.env, npm_config_cache: CACHE },
  });
  if (stamp.status !== 0) process.exit(stamp.status ?? 1);
} else {
  const [bin, ...args] = TASKS[task];
  run(bin, args);
}
