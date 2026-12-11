#!/usr/bin/env node
/**
 * Glimmerfall gameplay server (Oracle box).
 *
 * v0 duties: answer `/health`, keep a real WebSocket channel up for the client,
 * and publish how many Entities are gathered in each arena. Matches are still
 * simulated in the browser, so this is the seam an authoritative room loop
 * plugs into later rather than one today. Nothing here trusts the client for
 * anything but its chosen arena name.
 */
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT ?? 8101);
const HOST = process.env.HOST ?? "127.0.0.1";
const ARENAS = ["sundered", "duskwater", "glimmergate"];
const HEARTBEAT_MS = 30_000;
const BROADCAST_MS = 5_000;
const MAX_MESSAGE = 4 * 1024;
const STARTED = Date.now();
const VERSION = "0.1.0";

function arenaCounts() {
  const counts = Object.fromEntries(ARENAS.map((arena) => [arena, 0]));
  for (const client of wss.clients) {
    if (client.arena && counts[client.arena] !== undefined) counts[client.arena] += 1;
  }
  return counts;
}

function send(socket, payload) {
  if (socket.readyState !== socket.OPEN) return;
  socket.send(JSON.stringify(payload));
}

function presence(arena) {
  return { t: "presence", arena, players: arenaCounts()[arena] ?? 0, at: Date.now() };
}

function sendError(socket, error) {
  send(socket, { t: "error", error });
}

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://arena.local");

  if (req.method === "GET" && url.pathname === "/health") {
    json(res, 200, {
      ok: true,
      service: "glimmerfall-arena",
      version: VERSION,
      uptime: Math.round((Date.now() - STARTED) / 1000),
      players: wss.clients.size,
      arenas: arenaCounts(),
      at: new Date().toISOString(),
    });
    return;
  }

  if (url.pathname === "/ws") {
    json(res, 426, { ok: false, error: "upgrade-required" });
    return;
  }

  json(res, 404, { ok: false, error: "not-found" });
});

const wss = new WebSocketServer({
  server,
  path: "/ws",
  maxPayload: MAX_MESSAGE,
  clientTracking: true,
});

wss.on("connection", (socket) => {
  socket.arena = null;
  socket.isAlive = true;
  socket.on("pong", () => {
    socket.isAlive = true;
  });

  socket.on("message", (data, isBinary) => {
    if (isBinary) return sendError(socket, "binary-unsupported");

    let message;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return sendError(socket, "bad-json");
    }
    if (!message || typeof message !== "object") return sendError(socket, "bad-message");

    if (message.t === "hello") {
      if (!ARENAS.includes(message.arena)) return sendError(socket, "unknown-arena");
      socket.arena = message.arena;
      if (typeof message.name === "string") socket.name = message.name.slice(0, 32);
      send(socket, presence(message.arena));
      console.log(`[arena] ${socket.name ?? "entity"} entered ${message.arena}`);
      return;
    }

    if (message.t === "ping") return send(socket, { t: "pong", at: Date.now() });
    sendError(socket, "unknown-message");
  });

  socket.on("error", () => undefined);
  send(socket, { t: "welcome", arenas: ARENAS, version: VERSION, at: Date.now() });
});

const heartbeat = setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.isAlive === false) {
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, HEARTBEAT_MS);

const broadcast = setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.arena) send(socket, presence(socket.arena));
  }
}, BROADCAST_MS);

function shutdown(signal) {
  console.log(`[arena] ${signal} received, closing`);
  clearInterval(heartbeat);
  clearInterval(broadcast);
  for (const socket of wss.clients) socket.close(1001, "server-shutdown");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.listen(PORT, HOST, () => {
  console.log(`[arena] listening on http://${HOST}:${PORT} (ws path /ws)`);
});
