import http from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Client } from "pg";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 4001);
const HOST = process.env.HOST?.trim() || "0.0.0.0";
const DATABASE_URL = process.env.DATABASE_URL?.trim();
const WS_SIGNING_SECRET = (process.env.WS_SECRET || process.env.AUTH_SECRET || "").trim();
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const PG_CHANNEL = "yabota_chat";

if (!DATABASE_URL) {
  console.error("FATAL: DATABASE_URL is required");
  process.exit(1);
}
if (!WS_SIGNING_SECRET) {
  console.error("FATAL: WS_SECRET or AUTH_SECRET is required");
  process.exit(1);
}

function verifyTicket(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [encoded, receivedSig] = parts;
  if (!/^[0-9a-f]+$/i.test(receivedSig) || receivedSig.length !== 64) {
    return null;
  }

  const expectedHex = createHmac("sha256", WS_SIGNING_SECRET)
    .update(encoded)
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const receivedBuf = Buffer.from(receivedSig.toLowerCase(), "hex");
  if (expectedBuf.length !== receivedBuf.length) return null;
  if (!timingSafeEqual(expectedBuf, receivedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (
      !parsed ||
      typeof parsed.accountId !== "string" ||
      !parsed.accountId ||
      !Array.isArray(parsed.allowedChannels) ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      accountId: parsed.accountId,
      allowedChannels: parsed.allowedChannels.filter(
        (c) => typeof c === "string" && c.length > 0
      ),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function isOriginAllowed(origin) {
  if (ALLOWED_ORIGINS.length === 0) return true;
  if (!origin) return false;
  return ALLOWED_ORIGINS.includes(origin);
}

// Channel name -> Set<WebSocket>
const channels = new Map();

function subscribeSocket(ws, channelName) {
  let set = channels.get(channelName);
  if (!set) {
    set = new Set();
    channels.set(channelName, set);
  }
  set.add(ws);
}

function unsubscribeAll(ws) {
  for (const ch of ws.subscribedChannels || []) {
    const set = channels.get(ch);
    if (set) {
      set.delete(ws);
      if (set.size === 0) channels.delete(ch);
    }
  }
}

function broadcastToChannels(targetChannelNames, payloadObj, excludeSocket = null) {
  const serialized = JSON.stringify(payloadObj);
  const delivered = new Set();

  for (const channelName of targetChannelNames) {
    const set = channels.get(channelName);
    if (!set) continue;
    for (const client of set) {
      if (client === excludeSocket || delivered.has(client)) continue;
      if (client.readyState === 1) {
        delivered.add(client);
        client.send(serialized);
      }
    }
  }
}

let pgConnected = false;
let pgClient = null;
let pgReconnectDelayMs = 1000;

async function connectPostgresListener() {
  const client = new Client({ connectionString: DATABASE_URL });
  pgClient = client;

  client.on("notification", (msg) => {
    if (msg.channel !== PG_CHANNEL || !msg.payload) return;
    try {
      const event = JSON.parse(msg.payload);
      const targets = [];

      if (event.type === "data.changed") {
        if (event.venueId) {
          targets.push(`venue:${event.venueId}`);
        }
        if (event.vendorId) {
          targets.push(`vendor:${event.vendorId}`);
        }
        if (event.includeAdmins) {
          targets.push("admin:ops");
        }
        if (event.includePublic) {
          targets.push("public:catalog");
        }
        if (Array.isArray(event.recipientAccountIds)) {
          for (const id of event.recipientAccountIds) {
            if (typeof id === "string" && id) {
              targets.push(`user:${id}`);
            }
          }
        }
      } else {
        if (event.threadKind && event.threadId) {
          targets.push(`thread:${event.threadKind}:${event.threadId}`);
        }
        if (Array.isArray(event.recipientAccountIds)) {
          for (const id of event.recipientAccountIds) {
            if (typeof id === "string" && id) {
              targets.push(`user:${id}`);
            }
          }
        }
      }

      if (targets.length > 0) {
        // Routing fields (who the event is for) are only needed here. Sending them on
        // would tell every public:catalog listener which account just booked.
        const outgoing =
          event.type === "data.changed"
            ? { type: event.type, domains: event.domains, venueId: event.venueId, vendorId: event.vendorId, ts: event.ts }
            : event;
        broadcastToChannels(targets, outgoing);
      }
    } catch (err) {
      console.error("[ws-relay] failed to parse pg notification:", err);
    }
  });

  const scheduleReconnect = (err) => {
    if (pgClient !== client) return;
    pgConnected = false;
    pgClient = null;
    if (err) {
      console.error("[ws-relay] pg listener error:", err.message);
    }
    const delay = pgReconnectDelayMs;
    pgReconnectDelayMs = Math.min(pgReconnectDelayMs * 2, 15000);
    setTimeout(() => {
      connectPostgresListener().catch(() => {});
    }, delay);
  };

  client.on("error", scheduleReconnect);
  client.on("end", () => scheduleReconnect(null));

  try {
    await client.connect();
    await client.query(`LISTEN ${PG_CHANNEL}`);
    pgConnected = true;
    pgReconnectDelayMs = 1000;
    console.log(`[ws-relay] listening on pg channel '${PG_CHANNEL}'`);
  } catch (err) {
    scheduleReconnect(err);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        pgConnected,
        connections: wss.clients.size,
      })
    );
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", "http://localhost");
  if (url.pathname !== "/ws") {
    socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
    socket.destroy();
    return;
  }

  if (!isOriginAllowed(req.headers.origin)) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }

  const ticketToken = url.searchParams.get("ticket");
  const claims = verifyTicket(ticketToken);
  if (!claims) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.accountId = claims.accountId;
    ws.subscribedChannels = claims.allowedChannels;
    ws.isAlive = true;
    // Jitter spreads reconnects so clients don't all return at once.
    ws.expiresAt = Date.now() + MAX_SOCKET_LIFETIME_MS + Math.floor(Math.random() * 60_000);

    for (const ch of claims.allowedChannels) {
      subscribeSocket(ws, ch);
    }

    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws) => {
  ws.send(
    JSON.stringify({
      type: "ready",
      channels: ws.subscribedChannels,
      ts: Date.now(),
    })
  );

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    try {
      const data = JSON.parse(String(raw));
      if (
        data &&
        data.type === "typing" &&
        ws.accountId !== "anon" &&
        (data.threadKind === "venue" || data.threadKind === "vendor") &&
        typeof data.threadId === "string"
      ) {
        const ch = `thread:${data.threadKind}:${data.threadId}`;
        if (!ws.subscribedChannels.includes(ch)) return;
        broadcastToChannels(
          [ch],
          {
            type: "typing",
            threadKind: data.threadKind,
            threadId: data.threadId,
            senderId: ws.accountId,
            isTyping: Boolean(data.isTyping),
            ts: Date.now(),
          },
          ws
        );
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on("close", () => {
    unsubscribeAll(ws);
  });
});

// Channel access is checked only when the ticket is issued. Closing each socket after
// a fixed lifetime makes clients fetch a fresh ticket (both web clients reconnect and
// catch up automatically), so removed staff or revoked sessions lose access within
// this window instead of keeping it for the life of the socket.
const MAX_SOCKET_LIFETIME_MS = Number(process.env.WS_MAX_SOCKET_LIFETIME_MS) || 15 * 60_000;

const heartbeat = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      unsubscribeAll(ws);
      ws.terminate();
      continue;
    }
    if (ws.expiresAt && now >= ws.expiresAt) {
      unsubscribeAll(ws);
      ws.close(4001, "Ticket lifetime exceeded; reconnect with a new ticket");
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30_000);

wss.on("close", () => clearInterval(heartbeat));

connectPostgresListener();

server.listen(PORT, HOST, () => {
  console.log(`[ws-relay] listening on ${HOST}:${PORT}`);
});
