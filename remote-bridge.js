#!/usr/bin/env node
const http = require("http");
const net = require("net");
const tls = require("tls");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const ALLOWED = (process.env.ALLOWED || "zpool.ca,unmineable.com,litecoinpool.org,supportxmr.com,moneroocean.stream,prohashing.com").split(",");

function isAllowed(host) {
  const h = (host || "").toLowerCase();
  return ALLOWED.some(d => h === d || h.endsWith("." + d));
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Stratum WS bridge running\n");
});

const wss = new WebSocketServer({ server, path: "/stratum" });

wss.on("connection", (ws) => {
  let sock = null;
  ws.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.bridge === "connect") {
        if (!isAllowed(msg.host)) {
          ws.send(JSON.stringify({ bridge: "closed", reason: "domain not allowed" }));
          return;
        }
        const connect = msg.tls ? tls.connect : net.connect;
        sock = connect({ host: msg.host, port: msg.port, rejectUnauthorized: false }, () => {
          ws.send(JSON.stringify({ bridge: "connected", tls: !!msg.tls }));
        });
        sock.on("data", (buf) => {
          const lines = buf.toString().split("\n").filter(Boolean);
          lines.forEach(l => { try { ws.send(l); } catch {} });
        });
        sock.on("close", () => ws.send(JSON.stringify({ bridge: "closed", reason: "pool closed" })));
        sock.on("error", (e) => ws.send(JSON.stringify({ bridge: "closed", reason: e.message })));
      } else if (msg.bridge === "ping") {
        ws.send(JSON.stringify({ bridge: "pong" }));
      } else if (sock && sock.writable) {
        sock.write(JSON.stringify(msg) + "\n");
      }
    } catch {}
  });
  ws.on("close", () => { if (sock) sock.destroy(); });
});

server.listen(PORT, () => console.log("Bridge listening on", PORT));
