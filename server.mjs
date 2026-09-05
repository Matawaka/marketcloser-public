import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yandexDirectWorker from "./serverless/yandex-direct-reports-worker.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const APP_VERSION = "0.6.1";
const PROJECT_CORE_VERSION = "1.1.0";
const PROJECT_CORE_DIGEST = "b99b145b22eca75dc7d8079d53c7cfe9e7e1c6f6eb4165fc5b93976dff35d418";
const MAX_REQUEST_BYTES = 16_384;
const PUBLIC_FILES = new Set([
  "index.html",
  "legal.html",
  "styles.css",
  "decision-core.js",
  "adaptation-core.js",
  "terminology-core.js",
  "review-workflow-core.js",
  "project-core.js",
  "project-core-adapter.js",
  "project-core.json",
  "yandex-direct-core.js",
  "app.js",
  "pilot-shell.js",
  "yandex-direct-adapter.js",
  "audit.schema.json",
  "manifest.webmanifest",
  "icon.svg",
  "sw.js",
]);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
};
const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

function json(response, status, payload, headers = {}) {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
  response.end(JSON.stringify(payload));
}

async function readBoundedBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) {
      const error = new Error("Request too large");
      error.code = "BODY_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function copyRequestHeaders(request) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) headers.set(name, value.join(", "));
    else if (value != null) headers.set(name, value);
  }
  return headers;
}

async function sendWebResponse(webResponse, response) {
  const headers = { ...SECURITY_HEADERS };
  for (const [name, value] of webResponse.headers) headers[name] = value;
  const body = Buffer.from(await webResponse.arrayBuffer());
  headers["Content-Length"] = String(body.length);
  response.writeHead(webResponse.status, headers);
  response.end(body);
}

export function createMarketCloserServer(options = {}) {
  const appOrigin = String(options.appOrigin ?? process.env.APP_ORIGIN ?? "").replace(/\/$/, "");
  const directEnabled = options.directEnabled ?? process.env.YANDEX_DIRECT_PROXY_ENABLED === "true";
  const maxConcurrent = Math.min(4, Math.max(1, Number(options.maxConcurrent ?? process.env.MAX_DIRECT_CONCURRENT ?? 2) || 2));
  const upstreamTimeoutMs = Math.min(30_000, Math.max(1_000, Number(options.upstreamTimeoutMs ?? process.env.UPSTREAM_TIMEOUT_MS ?? 25_000) || 25_000));
  let activeDirectRequests = 0;

  return http.createServer(async (request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
    } catch {
      json(response, 400, { message: "Invalid request URL" });
      return;
    }

    if (pathname === "/healthz") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        json(response, 405, { message: "Method not allowed" }, { Allow: "GET, HEAD" });
        return;
      }
      json(response, 200, {
        status: "ok",
        appVersion: APP_VERSION,
        projectCoreVersion: PROJECT_CORE_VERSION,
        projectCoreDigest: PROJECT_CORE_DIGEST,
        storage: "none",
        directProxy: directEnabled ? "enabled" : "disabled",
      });
      return;
    }

    if (pathname === "/api/yandex-direct/reports") {
      if (!directEnabled || !appOrigin) {
        json(response, 503, { message: "Yandex Direct proxy is disabled" });
        return;
      }
      if (activeDirectRequests >= maxConcurrent) {
        json(response, 429, { message: "Too many concurrent report requests" }, { "Retry-After": "5" });
        return;
      }
      activeDirectRequests += 1;
      try {
        const body = await readBoundedBody(request);
        const webRequest = new Request(`http://localhost${request.url || pathname}`, {
          method: request.method,
          headers: copyRequestHeaders(request),
          body: request.method === "GET" || request.method === "HEAD" ? undefined : body,
        });
        const webResponse = await yandexDirectWorker.fetch(webRequest, {
          APP_ORIGIN: appOrigin,
          UPSTREAM_TIMEOUT_MS: upstreamTimeoutMs,
          UPSTREAM_FETCH: options.upstreamFetch,
        });
        await sendWebResponse(webResponse, response);
      } catch (error) {
        if (!response.headersSent) {
          json(response, error?.code === "BODY_TOO_LARGE" ? 413 : 500, {
            message: error?.code === "BODY_TOO_LARGE" ? "Request too large" : "Internal service error",
          });
        } else {
          response.destroy();
        }
      } finally {
        activeDirectRequests -= 1;
      }
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      json(response, 405, { message: "Method not allowed" }, { Allow: "GET, HEAD" });
      return;
    }
    const fileName = pathname === "/" ? "index.html" : pathname.slice(1);
    if (!PUBLIC_FILES.has(fileName)) {
      json(response, 404, { message: "Not found" });
      return;
    }
    try {
      const data = await readFile(path.join(root, fileName));
      const headers = {
        ...SECURITY_HEADERS,
        "Content-Type": MIME[path.extname(fileName)] || "application/octet-stream",
        "Cache-Control": fileName === "sw.js" || fileName.endsWith(".html") ? "no-cache" : "public, max-age=300",
        "Content-Length": String(data.length),
      };
      response.writeHead(200, headers);
      response.end(request.method === "HEAD" ? undefined : data);
    } catch {
      json(response, 404, { message: "Not found" });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  const server = createMarketCloserServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`MarketCloser stateless service listening on 0.0.0.0:${port}`);
  });
}
