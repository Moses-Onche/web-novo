// Serves the demo site and its MCP tool from one origin. It never calls a model.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { handleMcp } from "./services-tool.js";

const SITE = fileURLToPath(new URL("./site", import.meta.url));
const MAX_BODY = 64 * 1024;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function send(res, status, body = "", type = "text/plain; charset=utf-8", headers = {}) {
  res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}

function sameHost(origin, host) {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function serveMcp(req, res) {
  if (req.method !== "POST") return send(res, 405, "", undefined, { Allow: "POST" });
  // Only this site's own pages may call the tool from a browser.
  const { origin, host } = req.headers;
  if (origin && !sameHost(origin, host)) return send(res, 403, "Origin not allowed");

  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) return send(res, 413, "Request too large", undefined, { Connection: "close" });
  }
  let message;
  try {
    message = JSON.parse(body);
  } catch {
    return send(res, 400, '{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}', TYPES[".json"]);
  }
  const reply = handleMcp(message);
  return reply ? send(res, 200, JSON.stringify(reply), TYPES[".json"]) : send(res, 202);
}

async function serveFile(req, res, pathname) {
  if (!["GET", "HEAD"].includes(req.method)) return send(res, 405, "", undefined, { Allow: "GET, HEAD" });
  let file;
  try {
    file = normalize(join(SITE, decodeURIComponent(pathname === "/" ? "/index.html" : pathname)));
  } catch {
    return send(res, 400, "Bad path");
  }
  if (!file.startsWith(SITE + sep)) return send(res, 404, "Not found");
  // Peer sites must be able to read the published agent files (spec section 3.3).
  const headers = extname(file) === ".json" ? { "Access-Control-Allow-Origin": "*" } : {};
  try {
    const body = await readFile(file);
    return send(res, 200, req.method === "HEAD" ? "" : body, TYPES[extname(file)] || "text/plain; charset=utf-8", headers);
  } catch {
    return send(res, 404, "Not found");
  }
}

export function createDemoServer() {
  return createServer((req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    const work = pathname === "/mcp" ? serveMcp(req, res) : serveFile(req, res, pathname);
    work.catch((error) => {
      console.error(error);
      if (!res.headersSent) send(res, 500, "Server error");
      else res.destroy();
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080);
  createDemoServer().listen(port, "127.0.0.1", () => console.log(`Demo running at http://127.0.0.1:${port}/`));
}
