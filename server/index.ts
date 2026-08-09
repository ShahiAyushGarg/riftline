import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { randomUUID } from "node:crypto";

import {
  CONNECTION_TIMEOUT_MS,
  EMPTY_ROOM_TTL_MS,
  HEARTBEAT_MS,
  MAX_PLAYERS,
  TICK_MS,
  TICK_RATE,
} from "../src/shared/constants";
import type { ClientMessage, GameMode, ServerMessage } from "../src/shared/types";
import { GameRoom, ServerPlayer, validateMessage, type Transport } from "./room";

const PORT = Number(process.env.GAME_SERVER_PORT ?? 3001);
const DEV_MIN_PLAYERS = Number(process.env.GAME_MIN_PLAYERS ?? 1);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const IS_PROD = process.env.NODE_ENV === "production";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1

/* --------------------------- room manager --------------------------- */

class RoomManager {
  rooms = new Map<string, GameRoom>();

  generateCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = "";
      for (let i = 0; i < 5; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).toUpperCase().slice(-4)}`;
  }

  create(mode: GameMode, minPlayers: number): GameRoom {
    const room = new GameRoom(this.generateCode(), mode, minPlayers);
    this.rooms.set(room.code, room);
    console.log(`[ROOM] Created ${room.code} mode=${mode}`);
    return room;
  }

  findOpen(mode: GameMode): GameRoom | null {
    for (const room of this.rooms.values()) {
      if (room.settings.mode !== mode) continue;
      if (room.matchState !== "lobby") continue;
      if (room.players.size >= room.settings.maxPlayers) continue;
      return room;
    }
    return null;
  }

  cleanup(now: number) {
    for (const [code, room] of this.rooms) {
      if (room.players.size === 0 && room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) {
        this.rooms.delete(code);
        console.log(`[ROOM] Destroyed ${code} (empty)`);
      }
    }
  }
}

const manager = new RoomManager();

/* --------------------------- connections --------------------------- */

interface Conn {
  ws: WebSocket;
  player: ServerPlayer | null;
  room: GameRoom | null;
  lastSeen: number;
  alive: boolean;
}

const conns = new Set<Conn>();
/** sessionToken -> { playerId, roomCode } for reconnection */
const sessions = new Map<string, { player: ServerPlayer; roomCode: string | null }>();

function makeTransport(ws: WebSocket): Transport {
  return {
    send(msg: ServerMessage) {
      if (ws.readyState === ws.OPEN) {
        try {
          ws.send(JSON.stringify(msg));
        } catch {
          /* socket closing */
        }
      }
    },
    close() {
      try {
        ws.close();
      } catch {
        /* noop */
      }
    },
  };
}

function sendErr(conn: Conn, code: string, message: string) {
  conn.player?.send({ t: "error", code, message });
  if (!conn.player) {
    makeTransport(conn.ws).send({ t: "error", code, message });
  }
}

const httpServer = createServer((req, res) => {
  const origin = req.headers.origin;
  if (allowOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin ?? "*");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        rooms: manager.rooms.size,
        players: [...manager.rooms.values()].reduce((n, r) => n + r.players.size, 0),
        tickRate: TICK_RATE,
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

function allowOrigin(origin: string | undefined): boolean {
  if (!IS_PROD) return true;
  if (!origin) return false;
  if (ALLOWED_ORIGINS.length === 0) return false;
  return ALLOWED_ORIGINS.some((o) => o === origin || (o.startsWith("*.") && origin.endsWith(o.slice(1))));
}

const wss = new WebSocketServer({
  server: httpServer,
  verifyClient: ({ origin }, done) => {
    if (allowOrigin(origin)) return done(true);
    console.warn(`[SERVER] Rejected origin ${origin ?? "(none)"}`);
    done(false, 403, "Origin not allowed");
  },
});

wss.on("connection", (ws) => {
  const conn: Conn = { ws, player: null, room: null, lastSeen: Date.now(), alive: true };
  conns.add(conn);
  console.log("[PLAYER] Connected");

  ws.on("message", (raw) => {
    conn.lastSeen = Date.now();
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(raw));
    } catch {
      return;
    }
    const msg = validateMessage(parsed);
    if (!msg) return;
    try {
      handleMessage(conn, msg);
    } catch (err) {
      console.error("[SERVER] handler error", err);
      sendErr(conn, "SERVER_ERROR", "Unexpected server error");
    }
  });

  ws.on("pong", () => {
    conn.alive = true;
    conn.lastSeen = Date.now();
  });

  ws.on("close", () => {
    conns.delete(conn);
    const p = conn.player;
    if (p) {
      p.connected = false;
      p.disconnectedAt = Date.now();
      p.transport = null;
      const room = conn.room;
      if (room) {
        if (room.matchState === "lobby" || room.matchState === "match_end") {
          room.removePlayer(p.id);
          sessions.delete(p.sessionToken);
          console.log(`[ROOM] Player left ${room.code}`);
        } else {
          room.broadcastRoom();
          console.log(`[ROOM] Player dropped (grace) ${room.code}`);
        }
      } else {
        sessions.delete(p.sessionToken);
      }
    }
    console.log("[PLAYER] Disconnected");
  });

  ws.on("error", (e) => console.warn("[PLAYER] socket error", e.message));
});

function handleMessage(conn: Conn, msg: ClientMessage) {
  switch (msg.t) {
    case "hello": {
      const name = sanitizeName(msg.name);
      // reconnection attempt
      if (msg.sessionToken) {
        const prev = sessions.get(msg.sessionToken);
        if (prev) {
          const p = prev.player;
          p.transport = makeTransport(conn.ws);
          p.connected = true;
          p.name = name || p.name;
          conn.player = p;
          const room = prev.roomCode ? manager.rooms.get(prev.roomCode) ?? null : null;
          conn.room = room;
          p.send({ t: "welcome", id: p.id, sessionToken: p.sessionToken, tickRate: TICK_RATE });
          if (room && room.players.has(p.id)) {
            room.broadcastRoom();
            if (room.matchState === "playing" || room.matchState === "countdown") {
              p.send({
                t: "match_start",
                room: room.state(),
                spawn: [p.phys.x, p.phys.y, p.phys.z],
                yaw: p.yaw,
              });
            }
          }
          console.log(`[PLAYER] Reconnected ${p.name}`);
          return;
        }
      }
      const id = randomUUID();
      const token = randomUUID();
      const player = new ServerPlayer(id, name, token, makeTransport(conn.ws));
      conn.player = player;
      sessions.set(token, { player, roomCode: null });
      player.send({ t: "welcome", id, sessionToken: token, tickRate: TICK_RATE });
      return;
    }
    case "create_room": {
      const p = requirePlayer(conn);
      if (!p) return;
      leaveRoom(conn);
      const mode: GameMode = msg.mode === "ffa" ? "ffa" : "tdm";
      const room = manager.create(mode, clampMin(msg.minPlayers));
      joinRoom(conn, room);
      return;
    }
    case "quick_play": {
      const p = requirePlayer(conn);
      if (!p) return;
      leaveRoom(conn);
      const mode: GameMode = msg.mode === "ffa" ? "ffa" : "tdm";
      const room = manager.findOpen(mode) ?? manager.create(mode, DEV_MIN_PLAYERS);
      joinRoom(conn, room);
      return;
    }
    case "join_room": {
      const p = requirePlayer(conn);
      if (!p) return;
      const code = String(msg.code ?? "").toUpperCase().trim();
      if (!/^[A-Z0-9]{4,6}$/.test(code)) {
        sendErr(conn, "INVALID_ROOM_CODE", "INVALID ROOM CODE");
        return;
      }
      const room = manager.rooms.get(code);
      if (!room) {
        sendErr(conn, "ROOM_NOT_FOUND", "ROOM NOT FOUND");
        return;
      }
      if (room.isFull) {
        sendErr(conn, "ROOM_FULL", "ROOM IS FULL");
        return;
      }
      if (room.matchState === "playing" || room.matchState === "countdown") {
        sendErr(conn, "MATCH_STARTED", "MATCH ALREADY STARTED");
        return;
      }
      leaveRoom(conn);
      joinRoom(conn, room);
      return;
    }
    case "leave_room": {
      leaveRoom(conn);
      conn.player?.send({ t: "room_left" });
      return;
    }
    case "set_ready": {
      const p = conn.player;
      if (!p || !conn.room) return;
      p.ready = !!msg.ready;
      conn.room.broadcastRoom();
      return;
    }
    case "set_mode": {
      const p = conn.player;
      if (!p || !conn.room) return;
      if (conn.room.hostId !== p.id) return;
      conn.room.setMode(msg.mode === "ffa" ? "ffa" : "tdm");
      return;
    }
    case "start_match": {
      const p = conn.player;
      if (!p || !conn.room) return;
      const err = conn.room.startMatch(p.id);
      if (err) sendErr(conn, err, err.replace(/_/g, " "));
      return;
    }
    case "input": {
      if (!conn.player || !conn.room) return;
      conn.room.handleInput(conn.player, msg.cmds);
      return;
    }
    case "shoot": {
      if (!conn.player || !conn.room) return;
      conn.room.handleShoot(conn.player, msg.origin, msg.dir, msg.weapon);
      return;
    }
    case "reload": {
      if (!conn.player || !conn.room) return;
      conn.room.handleReload(conn.player);
      return;
    }
    case "switch": {
      if (!conn.player || !conn.room) return;
      conn.room.handleSwitch(conn.player, msg.weapon);
      return;
    }
    case "respawn": {
      if (!conn.player || !conn.room) return;
      const room = conn.room;
      if (room.matchState === "match_end") room.returnToLobby();
      return;
    }
    case "ping": {
      conn.player?.send({ t: "pong", ts: msg.ts });
      return;
    }
    default:
      return;
  }
}

function clampMin(v: number | undefined): number {
  const n = Number(v ?? DEV_MIN_PLAYERS);
  if (!isFinite(n)) return DEV_MIN_PLAYERS;
  return Math.max(1, Math.min(MAX_PLAYERS, Math.floor(n)));
}

function requirePlayer(conn: Conn): ServerPlayer | null {
  if (!conn.player) {
    sendErr(conn, "NO_SESSION", "SERVER UNAVAILABLE");
    return null;
  }
  return conn.player;
}

function joinRoom(conn: Conn, room: GameRoom) {
  const p = conn.player;
  if (!p) return;
  conn.room = room;
  const session = sessions.get(p.sessionToken);
  if (session) session.roomCode = room.code;
  room.addPlayer(p);
  p.send({ t: "room", room: room.state() });
  console.log(`[ROOM] Player joined ${room.code} (${room.players.size}/${room.settings.maxPlayers})`);
}

function leaveRoom(conn: Conn) {
  const p = conn.player;
  if (!p || !conn.room) return;
  const room = conn.room;
  room.removePlayer(p.id);
  conn.room = null;
  const session = sessions.get(p.sessionToken);
  if (session) session.roomCode = null;
  console.log(`[ROOM] Player left ${room.code}`);
}

function sanitizeName(raw: unknown): string {
  const s = String(raw ?? "").replace(/[^\w \-.]/g, "").trim().slice(0, 16);
  return s || `Operator${Math.floor(Math.random() * 900 + 100)}`;
}

/* --------------------------- loops --------------------------- */

setInterval(() => {
  const now = Date.now();
  for (const room of manager.rooms.values()) {
    try {
      room.update(now);
    } catch (err) {
      console.error(`[ROOM] tick error ${room.code}`, err);
    }
  }
}, TICK_MS);

setInterval(() => {
  const now = Date.now();
  manager.cleanup(now);
  for (const conn of conns) {
    if (now - conn.lastSeen > CONNECTION_TIMEOUT_MS) {
      console.log("[PLAYER] Timed out, closing socket");
      conn.ws.terminate();
      conns.delete(conn);
      continue;
    }
    try {
      conn.ws.ping();
    } catch {
      /* noop */
    }
  }
  // drop players whose reconnect grace expired
  for (const room of manager.rooms.values()) {
    for (const p of [...room.players.values()]) {
      if (!p.connected && now - p.disconnectedAt > 30_000) {
        room.removePlayer(p.id);
        sessions.delete(p.sessionToken);
        console.log(`[ROOM] Player removed after grace ${room.code}`);
      }
    }
  }
}, HEARTBEAT_MS);

httpServer.listen(PORT, () => {
  console.log(`[SERVER] Started on port ${PORT} (tick ${TICK_RATE}Hz, min players ${DEV_MIN_PLAYERS})`);
  if (IS_PROD && ALLOWED_ORIGINS.length === 0) {
    console.warn("[SERVER] NODE_ENV=production but ALLOWED_ORIGINS is empty — all origins rejected.");
  }
});
