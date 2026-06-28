import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkOptionsFromSearchParams,
  checkUvAndNotify,
  readConfig,
  validateCheckOptions,
  validateConfig
} from "./sunscreen.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "..", "public");
const config = readConfig();
const configErrors = validateConfig(config);

if (configErrors.length > 0) {
  console.error(configErrors.join("\n"));
  process.exit(1);
}

const state = {};
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(JSON.stringify(body, null, 2));
}

async function runCheck() {
  try {
    const result = await checkUvAndNotify(config, state);
    console.log(`[uv-check] uv=${result.uvIndex} threshold=${result.threshold} notified=${result.notified}`);
    return result;
  } catch (error) {
    console.error(`[uv-check] ${error.message}`);
    throw error;
  }
}

async function serveStatic(response, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.join(publicDir, safePath);
  const relativePath = path.relative(publicDir, filePath);

  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    sendJson(response, 403, { ok: false, error: "Forbidden" });
    return;
  }

  try {
    const body = await readFile(filePath);
    response.writeHead(200, {
      "content-type": contentTypes[path.extname(filePath)] || "application/octet-stream"
    });
    response.end(body);
  } catch {
    sendJson(response, 404, {
      ok: false,
      error: "Not found. Try GET /, GET /health, GET /api/config, or GET /api/check."
    });
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/health") {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/config") {
    sendJson(response, 200, {
      latitude: config.latitude,
      longitude: config.longitude,
      threshold: config.threshold,
      checkIntervalMinutes: config.checkIntervalMinutes
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/check") {
    const checkConfig = checkOptionsFromSearchParams(url.searchParams, config);
    const errors = validateCheckOptions(checkConfig);

    if (errors.length > 0) {
      sendJson(response, 400, { ok: false, errors });
      return;
    }

    try {
      sendJson(response, 200, await checkUvAndNotify(checkConfig, state));
    } catch (error) {
      sendJson(response, 502, { ok: false, error: error.message });
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/check") {
    try {
      sendJson(response, 200, await runCheck());
    } catch (error) {
      sendJson(response, 502, { ok: false, error: error.message });
    }
    return;
  }

  if (request.method === "GET") {
    await serveStatic(response, url.pathname);
    return;
  }

  sendJson(response, 405, { ok: false, error: "Method not allowed." });
});

server.on("error", (error) => {
  console.error(`Unable to start Sunscreen UV service: ${error.message}`);
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  console.log(`Sunscreen UV service listening on http://${config.host}:${config.port}`);
  console.log(`Checking latitude=${config.latitude}, longitude=${config.longitude}, threshold=${config.threshold}`);
});

runCheck().catch(() => {});
setInterval(() => {
  runCheck().catch(() => {});
}, config.checkIntervalMinutes * 60 * 1000);
