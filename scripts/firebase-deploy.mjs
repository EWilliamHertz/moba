#!/usr/bin/env node
/**
 * Deploy Firebase Hosting and Firestore rules without `firebase-tools`.
 *
 * Why: the CLI reads FIREBASE_TOKEN as a `firebase login:ci` refresh token. It
 * also accepts a service account key, but only as a file path
 * (GOOGLE_APPLICATION_CREDENTIALS). This script takes the service account JSON
 * from the FIREBASE_TOKEN environment variable, mints an access token in
 * memory, and calls the Google APIs directly. No key file is written.
 *
 *   FIREBASE_TOKEN='<service account json>' node scripts/firebase-deploy.mjs --only hosting
 *   ... --only firestore:rules
 *   ... --only hosting,firestore:rules
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const PROJECT = "glimmerfall-shared";
const SITE = "glimmermoba";
const ROOT = path.resolve(import.meta.dirname, "..");

const log = (...parts) => console.log("[deploy]", ...parts);

function readServiceAccount() {
  const raw = process.env.FIREBASE_TOKEN;
  if (!raw) throw new Error("FIREBASE_TOKEN is not set");
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(
      "FIREBASE_TOKEN is not JSON. A service account key is needed here; a login:ci token is not supported by this script.",
    );
  }
  if (!json.private_key || !json.client_email) {
    throw new Error("FIREBASE_TOKEN JSON is not a service account key");
  }
  return json;
}

async function accessToken(sa) {
  const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: sa.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const unsigned = `${b64({ alg: "RS256", typ: "JWT", kid: sa.private_key_id })}.${b64(claims)}`;
  const signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key).toString("base64url");
  const assertion = `${unsigned}.${signature}`;

  const response = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`token exchange failed: ${response.status} ${body.error || ""} ${body.error_description || ""}`);
  }
  return body.access_token;
}

function makeCaller(getToken) {
  return async function call(url, { method = "GET", body, raw, headers = {} } = {}) {
    const token = await getToken();
    const response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(raw ? {} : body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const text = await response.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    if (!response.ok) {
      const message = parsed?.error?.message || text.slice(0, 400);
      throw new Error(`${method} ${url} -> ${response.status}: ${message}`);
    }
    return parsed;
  };
}

/** firebase.json patterns -> Hosting v1beta1 globs. */
function buildServingConfig(hosting) {
  const config = {};
  if (hosting.cleanUrls !== undefined) config.cleanUrls = hosting.cleanUrls;
  if (hosting.trailingSlash !== undefined) config.trailingSlash = hosting.trailingSlash;
  if (hosting.rewrites?.length) {
    config.rewrites = hosting.rewrites.map((rule) => ({
      glob: rule.source,
      ...(rule.destination ? { path: rule.destination } : {}),
      ...(rule.function ? { function: rule.function } : {}),
      ...(rule.run ? { run: rule.run } : {}),
    }));
  }
  if (hosting.redirects?.length) {
    config.redirects = hosting.redirects.map((rule) => ({
      glob: rule.source,
      statusCode: rule.type ?? 301,
      location: rule.destination,
    }));
  }
  if (hosting.headers?.length) {
    config.headers = hosting.headers.map((rule) => ({
      glob: rule.source,
      headers: Object.fromEntries(rule.headers.map((entry) => [entry.key, entry.value])),
    }));
  }
  return config;
}

/** Walk the public folder the way `firebase deploy` does. */
async function collectFiles(publicDir, ignore) {
  const matchesIgnore = (rel) =>
    ignore.some((pattern) => {
      if (pattern === "firebase.json") return rel === "firebase.json";
      if (pattern === "**/.*") return rel.split("/").some((part) => part.startsWith("."));
      if (pattern === "**/node_modules/**") return rel.split("/").includes("node_modules");
      return false;
    });

  const files = new Map();
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(publicDir, full).split(path.sep).join("/");
      if (matchesIgnore(rel)) continue;
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) files.set(rel, full);
    }
  }
  await walk(publicDir);
  return files;
}

async function deployHosting(call) {
  const firebaseJson = JSON.parse(await fs.readFile(path.join(ROOT, "firebase.json"), "utf8"));
  const hosting = firebaseJson.hosting ?? {};
  const publicDir = path.join(ROOT, hosting.public ?? "dist");
  const versionConfig = buildServingConfig(hosting);

  const files = await collectFiles(publicDir, hosting.ignore ?? []);
  if (files.size === 0) throw new Error(`${publicDir} has no files to deploy`);
  log(`hosting: ${files.size} files from ${path.relative(ROOT, publicDir)}`);

  const base = `https://firebasehosting.googleapis.com/v1beta1/sites/${SITE}`;

  const hashes = new Map();
  const manifest = {};
  for (const [rel, full] of files) {
    const gzip = zlib.gzipSync(await fs.readFile(full), { level: 9 });
    const hash = crypto.createHash("sha256").update(gzip).digest("hex");
    hashes.set(hash, gzip);
    manifest[`/${rel}`] = hash;
  }

  const version = await call(`${base}/versions`, { method: "POST", body: { config: versionConfig } });
  const versionId = version.name.split("/").pop();
  log(`hosting: version ${versionId} created`);

  const populated = await call(`${base}/versions/${versionId}:populateFiles`, {
    method: "POST",
    body: { files: manifest },
  });
  const required = populated.uploadRequiredHashes ?? [];
  log(`hosting: ${required.length} files need upload, ${files.size - required.length} already known`);

  const uploadUrl = populated.uploadUrl;
  let uploaded = 0;
  let cursor = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (cursor < required.length) {
      const hash = required[cursor++];
      await call(`${uploadUrl}/${hash}`, {
        method: "POST",
        raw: hashes.get(hash),
        headers: { "content-type": "application/octet-stream" },
      });
      uploaded += 1;
      if (uploaded % 25 === 0) log(`hosting: uploaded ${uploaded}/${required.length}`);
    }
  });
  await Promise.all(workers);
  log(`hosting: uploaded ${uploaded}/${required.length}`);

  await call(`${base}/versions/${versionId}?updateMask=status`, {
    method: "PATCH",
    body: { status: "FINALIZED" },
  });

  const release = await call(`${base}/releases?versionName=sites/${SITE}/versions/${versionId}`, { method: "POST", body: {} });
  log(`hosting: released ${release.name} at ${release.releaseTime ?? ""}`);
  return `https://${SITE}.web.app`;
}

async function deployRules(call) {
  const rulesPath = path.join(ROOT, "firestore.rules");
  const content = await fs.readFile(rulesPath, "utf8");
  const ruleset = await call(`https://firebaserules.googleapis.com/v1/projects/${PROJECT}/rulesets`, {
    method: "POST",
    body: { source: { files: [{ name: "firestore.rules", content }] } },
  });
  log(`rules: ruleset ${ruleset.name} created`);
  const releaseName = `projects/${PROJECT}/releases/cloud.firestore`;
  const release = await call(`https://firebaserules.googleapis.com/v1/${releaseName}`, {
    method: "PATCH",
    body: { release: { name: releaseName, rulesetName: ruleset.name }, updateMask: "rulesetName" },
  });
  log(`rules: release ${release.name} now uses ${release.rulesetName}`);
  return ruleset.name;
}

async function main() {
  const onlyArg = process.argv.find((arg) => arg.startsWith("--only"));
  const only = onlyArg
    ? (onlyArg.includes("=") ? onlyArg.split("=")[1] : "-").split(",").filter(Boolean)
    : ["hosting", "firestore:rules"];
  if (only[0] === "-") {
    const next = process.argv[process.argv.indexOf(onlyArg) + 1];
    only.splice(0, only.length, ...(next ?? "").split(",").filter(Boolean));
  }

  const sa = readServiceAccount();
  let cached;
  const getToken = async () => {
    if (!cached || cached.expires < Date.now()) {
      cached = { value: await accessToken(sa), expires: Date.now() + 50 * 60 * 1000 };
    }
    return cached.value;
  };
  const call = makeCaller(getToken);

  if (only.includes("hosting")) {
    const url = await deployHosting(call);
    log(`hosting: live at ${url}`);
  }
  if (only.includes("firestore:rules")) {
    await deployRules(call);
  }
  log("done");
}

main().catch((error) => {
  console.error("[deploy] FAILED:", error.message);
  process.exit(1);
});
