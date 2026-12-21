const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const { Parser } = require("expr-eval");

const app = express();
app.use(cors());
app.get("/health", (_req, res) => res.json({ ok: true }));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const rooms = new Map();
const parser = new Parser({
  operators: { assignment: false, logical: false, comparison: false, in: false, conditional: false }
});
const MAX_PLAYERS = 4;
const X_MIN = -10, X_MAX = 10, Y_MIN = -8, Y_MAX = 8;

function makeCode() {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}
function makeTarget() {
  return {
    x: Math.round((Math.random() * 12 - 6) * 10) / 10,
    y: Math.round((Math.random() * 10 - 5) * 10) / 10
  };
}
function publicRoom(room) {
  return {
    code: room.code,
    players: room.players.map(p => ({ id: p.id, name: p.name, score: p.score })),
    target: room.target,
    turnIndex: room.turnIndex,
    started: room.started,
    round: room.round,
    lastShot: room.lastShot,
    status: room.status
  };
}
function emitRoom(room) {
  io.to(room.code).emit("room-state", publicRoom(room));
}
function validExpression(expression) {
  if (typeof expression !== "string" || expression.length > 100) return null;
  try {
    const ast = parser.parse(expression);
    const vars = ast.variables();
    if (vars.some(v => v !== "x")) return null;
    // Evaluate only a bounded set of points; reject non-finite or extreme results.
    const fn = x => ast.evaluate({ x });
    for (let x = X_MIN; x <= X_MAX; x += 0.5) {
      const y = fn(x);
      if (!Number.isFinite(y) || Math.abs(y) > 10000) return null;
    }
    return fn;
  } catch {
    return null;
  }
}
function curveDistance(fn, target) {
  let best = Infinity;
  for (let x = X_MIN; x <= X_MAX; x += 0.025) {
    let y;
    try { y = fn(x); } catch { continue; }
    if (!Number.isFinite(y) || Math.abs(y) > 10000) continue;
    best = Math.min(best, Math.hypot(x - target.x, y - target.y));
  }
  return best;
}
function nextTurn(room) {
  if (!room.players.length) return;
  room.turnIndex = (room.turnIndex + 1) % room.players.length;
  if (room.turnIndex === 0) {
    room.round += 1;
    room.target = makeTarget();
  }
}

io.on("connection", socket => {
  socket.on("create-room", ({ name }, reply) => {
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const room = {
      code, players: [{ id: socket.id, name: String(name || "Spieler").slice(0, 18), score: 0 }],
      target: makeTarget(), turnIndex: 0, started: false, round: 1,
      lastShot: null, status: "Warte auf Mitspieler"
    };
    rooms.set(code, room);
    socket.join(code);
    reply?.({ ok: true, room: publicRoom(room) });
    emitRoom(room);
  });

  socket.on("join-room", ({ code, name }, reply) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room) return reply?.({ ok: false, error: "Raum nicht gefunden." });
    if (room.started) return reply?.({ ok: false, error: "Die Runde läuft bereits." });
    if (room.players.length >= MAX_PLAYERS) return reply?.({ ok: false, error: "Der Raum ist voll." });
    if (room.players.some(p => p.id === socket.id)) return reply?.({ ok: true, room: publicRoom(room) });
    room.players.push({ id: socket.id, name: String(name || "Spieler").slice(0, 18), score: 0 });
    socket.join(room.code);
    if (room.players.length >= 2) room.status = "Bereit zum Start";
    reply?.({ ok: true, room: publicRoom(room) });
    emitRoom(room);
  });

  socket.on("start-game", ({ code }) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.players[0]?.id !== socket.id || room.players.length < 2) return;
    room.started = true;
    room.status = "Spiel läuft";
    room.turnIndex = 0;
    emitRoom(room);
  });

  socket.on("submit-curve", ({ code, expression }, reply) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || !room.started) return reply?.({ ok: false, error: "Kein aktives Spiel." });
    const current = room.players[room.turnIndex];
    if (!current || current.id !== socket.id) return reply?.({ ok: false, error: "Du bist gerade nicht an der Reihe." });
    const fn = validExpression(expression);
    if (!fn) return reply?.({ ok: false, error: "Ungültiger Ausdruck. Erlaubt ist eine Funktion mit x." });

    const distance = curveDistance(fn, room.target);
    const points = Math.max(0, Math.round(100 - distance * 12));
    current.score += points;
    room.lastShot = {
      player: current.name,
      expression,
      distance: Math.round(distance * 100) / 100,
      points,
      target: room.target
    };
    nextTurn(room);
    room.status = "Spiel läuft";
    reply?.({ ok: true, points, distance: room.lastShot.distance });
    emitRoom(room);
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms) {
      const idx = room.players.findIndex(p => p.id === socket.id);
      if (idx === -1) continue;
      room.players.splice(idx, 1);
      if (!room.players.length) rooms.delete(code);
      else {
        if (idx < room.turnIndex) room.turnIndex--;
        if (room.turnIndex >= room.players.length) room.turnIndex = 0;
        room.status = "Ein Spieler hat den Raum verlassen";
        emitRoom(room);
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log(`Curve Clash Server läuft auf :${PORT}`));
