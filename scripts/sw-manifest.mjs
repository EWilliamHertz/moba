#!/usr/bin/env node
/**
 * Stamps the service worker after `vite build`.
 *
 * The hashed script and stylesheet names change on every build, so the worker
 * cannot list them in source. This script reads dist/assets, writes the list
 * into `dist/sw.js` as `BUILD`, and puts a short hash in the cache name. A new
 * build therefore installs a new cache and drops the old one on activate.
 *
 * Only small, immutable build output belongs here: models, music and the
 * portrait art are streamed on demand and must not sit in the shell cache.
 */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const ASSETS = path.join(DIST, "assets");

const names = (await readdir(ASSETS)).filter((name) => /\.(?:js|css)$/.test(name)).sort();
const entries = names.map((name) => `/assets/${name}`);
const hash = createHash("sha1").update(entries.join("|")).digest("hex").slice(0, 8);

const workerPath = path.join(DIST, "sw.js");
const source = await readFile(workerPath, "utf8");
const stamped = source
  .replace(
    /const CACHE = "glimmerfall-shell-[^"]*";/,
    `const CACHE = "glimmerfall-shell-${hash}";`,
  )
  .replace(/const BUILD = \[\];/, `const BUILD = ${JSON.stringify(entries)};`);

if (stamped === source) {
  console.error("sw-manifest: the BUILD or CACHE line was not found in dist/sw.js");
  process.exit(1);
}

await writeFile(workerPath, stamped);
console.log(`sw-manifest: ${entries.length} assets in glimmerfall-shell-${hash}`);
