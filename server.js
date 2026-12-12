import express from "express";
import { WebSocketServer } from "ws";
import * as Y from "yjs";
import * as sync from "y-protocols/sync";
import * as awareness from "y-protocols/awareness";
import * as enc from "lib0/encoding";
import * as dec from "lib0/decoding";
import tasks from "./public/tasks.json" with { type: "json" };

const app = express();
app.use(
  "/python",
  (req, res, next) => {
    res.set(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; connect-src 'self'",
    );
    next();
  },
  express.static("node_modules/pyodide"),
);
app.use(express.static("public"), express.static("dist"));
const server = app.listen(
  process.env.PORT || 3000,
  process.env.HOST || "127.0.0.1",
  (error) => {
    if (error) throw error;
    console.log("DuPro port", server.address().port);
  },
);
const rooms = new Map();
const sockets = new WebSocketServer({ server, maxPayload: 1024 * 1024 });

function packet(kind, write) {
  const out = enc.createEncoder();
  enc.writeVarUint(out, kind);
  write(out);
  return enc.toUint8Array(out);
}
function createRoom() {
  const doc = new Y.Doc();
  doc.getMap("shared").set("task", tasks[0]);
  doc.getText("code").insert(0, tasks[0].code);
  const people = new awareness.Awareness(doc);
  people.setLocalState(null);
  const peers = new Map();
  function broadcast(data) {
    for (const ws of peers.keys()) if (ws.readyState === 1) ws.send(data);
  }
  doc.on("update", (update) =>
    broadcast(packet(0, (out) => sync.writeUpdate(out, update))),
  );
  people.on("update", ({ added, updated, removed }, ws) => {
    const ids = peers.get(ws);
    added.forEach((id) => ids?.add(id));
    removed.forEach((id) => ids?.delete(id));
    broadcast(presence([...added, ...updated, ...removed]));
  });
  function presence(ids) {
    return packet(1, (out) =>
      enc.writeVarUint8Array(out, awareness.encodeAwarenessUpdate(people, ids)),
    );
  }
  return { doc, people, peers, presence };
}
sockets.on("connection", (ws, req) => {
  const id = req.url.match(/^\/room\/([a-f0-9]{32})$/)?.[1];
  if (
    !id ||
    (req.headers.origin &&
      (!URL.canParse(req.headers.origin) ||
        new URL(req.headers.origin).host !== req.headers.host))
  )
    return ws.close(1008);
  if (!rooms.has(id)) rooms.set(id, createRoom());
  const room = rooms.get(id);
  clearTimeout(room.timer);
  const { doc, people, peers, presence } = room;
  const ids = new Set();
  peers.set(ws, ids);
  ws.on("error", () => ws.terminate());
  ws.on("close", () => {
    peers.delete(ws);
    awareness.removeAwarenessStates(people, [...ids], null);
    if (!peers.size)
      room.timer = setTimeout(() => {
        rooms.delete(id);
        doc.destroy();
      }, 86400000);
  });
  ws.on("message", (data) => {
    try {
      const reader = dec.createDecoder(data);
      const kind = dec.readVarUint(reader);
      if (kind === 0) {
        const reply = packet(0, (out) =>
          sync.readSyncMessage(reader, out, doc, ws),
        );
        if (reply.length > 1) ws.send(reply);
      } else if (kind === 1) {
        awareness.applyAwarenessUpdate(
          people,
          dec.readVarUint8Array(reader),
          ws,
        );
      }
    } catch {
      ws.close(1003);
    }
  });
  ws.send(packet(0, (out) => sync.writeSyncStep1(out, doc)));
  ws.send(presence([...people.getStates().keys()]));
});
