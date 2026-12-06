"use strict";

const { createServer } = require("node:http");
const { lstat, readFile, realpath } = require("node:fs/promises");
const path = require("node:path");
const { createPlan } = require("../src/planner");
const { getLocale } = require("../src/localization");
const { createPiAppService } = require("../src/pi-app-service");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 4174);
const RENDERER_ROOT = path.resolve(__dirname, "../src/renderer");
const OUTPUT_ROOT = path.resolve(
  process.env.BYA_OUTPUT_DIR || path.join(__dirname, "../test-output/generated-apps")
);
const MAX_REQUEST_BYTES = 1024 * 1024;
const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};
const GENERATED_APP_FILES = new Set(["README.md", "app.js", "build-flow.css", "index.html", "styles.css"]);

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  }).end(JSON.stringify(value));
}

function requestError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function streamPiOperation(response, runOperation, heartbeatIntervalMs) {
  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const sendEvent = (event) => {
    if (!response.destroyed && !response.writableEnded) {
      response.write(`data: ${JSON.stringify(event)}\n\n`);
    }
  };
  const heartbeat = setInterval(() => {
    if (!response.destroyed && !response.writableEnded) {
      response.write(": keepalive\n\n");
    }
  }, heartbeatIntervalMs);

  try {
    const result = await runOperation(sendEvent);
    sendEvent({ type: "complete", result });
  } catch (error) {
    sendEvent({ type: "error", message: error.message || "Pi could not generate the app." });
  } finally {
    clearInterval(heartbeat);
    response.end();
  }
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) {
      tooLarge = true;
    } else if (!tooLarge) {
      chunks.push(chunk);
    }
  }

  if (tooLarge) {
    throw requestError(413, "Request body is too large.");
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw requestError(400, "Request body must be valid JSON.");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw requestError(400, "Request body must be a JSON object.");
  }

  return body;
}

async function handleApiRequest(request, response, pathname, piService, heartbeatIntervalMs) {
  if (request.method !== "POST") {
    response.writeHead(405, { Allow: "POST" }).end("Method not allowed");
    return;
  }

  const endpoint = pathname.slice("/api/".length);
  const supportedEndpoints = [
    "create-plan",
    "get-locale",
    "is-test-mode",
    "pi-status",
    "pi-auth-start",
    "pi-auth-exchange",
    "pi-refresh-models",
    "pi-generate-app",
    "pi-edit-app",
    "pi-test-model",
    "pi-disconnect",
  ];
  if (!supportedEndpoints.includes(endpoint)) {
    response.writeHead(404).end("Not found");
    return;
  }

  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message });
    return;
  }

  if (endpoint === "pi-generate-app" || endpoint === "pi-edit-app" || endpoint === "pi-test-model") {
    await streamPiOperation(response, (sendEvent) => {
      if (endpoint === "pi-test-model") return piService.testModel(body.modelId, sendEvent);
      if (endpoint === "pi-edit-app") {
        return piService.editGeneratedApp(
          body.projectId,
          body.request,
          body.modelId,
          sendEvent
        );
      }
      return piService.generateApp(body.plan, body.modelId, sendEvent);
    }, heartbeatIntervalMs);
    return;
  }

  try {
    if (endpoint === "create-plan") {
      sendJson(response, 200, createPlan(body.answers, body.language));
    } else if (endpoint === "get-locale") {
      sendJson(response, 200, getLocale(body.language));
    } else if (endpoint === "is-test-mode") {
      sendJson(response, 200, { isTestMode: true });
    } else if (endpoint === "pi-status") {
      sendJson(response, 200, piService.getStatus());
    } else if (endpoint === "pi-auth-start") {
      sendJson(response, 200, await piService.startOpenRouterLogin());
    } else if (endpoint === "pi-auth-exchange") {
      sendJson(response, 200, await piService.exchangeOpenRouterCode(body.code));
    } else if (endpoint === "pi-refresh-models") {
      sendJson(response, 200, { models: await piService.refreshModels() });
    } else {
      sendJson(response, 200, await piService.disconnectOpenRouter());
    }
  } catch (error) {
    const status = error.statusCode ||
      (endpoint === "create-plan" || endpoint === "get-locale" ? 400 : 500);
    sendJson(response, status, { error: error.message });
  }
}

async function serveGeneratedAppFile(response, pathname, outputRoot) {
  const segments = pathname.slice("/generated-apps/".length).split("/").filter(Boolean);
  const [projectId, requestedFile] = segments;
  const fileName = requestedFile || "index.html";
  if (segments.length > 2 || !projectId ||
      !/^[a-z0-9][a-z0-9-]{0,99}$/.test(projectId) ||
      !GENERATED_APP_FILES.has(fileName)) {
    response.writeHead(404).end("Not found");
    return;
  }

  try {
    const rootInfo = await lstat(outputRoot);
    if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
      response.writeHead(404).end("Not found");
      return;
    }
    const rootPath = await realpath(outputRoot);
    const projectPath = path.join(rootPath, projectId);
    const projectInfo = await lstat(projectPath);
    if (!projectInfo.isDirectory() || projectInfo.isSymbolicLink() ||
        path.dirname(await realpath(projectPath)) !== rootPath) {
      response.writeHead(404).end("Not found");
      return;
    }

    const filePath = path.join(projectPath, fileName);
    const fileInfo = await lstat(filePath);
    const resolvedFilePath = await realpath(filePath);
    if (!fileInfo.isFile() || fileInfo.isSymbolicLink() ||
        path.dirname(resolvedFilePath) !== projectPath) {
      response.writeHead(404).end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[path.extname(fileName)] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    }).end(await readFile(resolvedFilePath));
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      response.writeHead(404).end("Not found");
      return;
    }
    throw error;
  }
}

async function handleRequest(request, response, piService, outputRoot, heartbeatIntervalMs) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, `http://${HOST}`).pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }

  if (pathname.startsWith("/api/")) {
    await handleApiRequest(request, response, pathname, piService, heartbeatIntervalMs);
    return;
  }

  if (pathname.startsWith("/generated-apps/")) {
    if (request.method !== "GET") {
      response.writeHead(405, { Allow: "GET" }).end("Method not allowed");
      return;
    }
    await serveGeneratedAppFile(response, pathname, outputRoot);
    return;
  }

  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET" }).end("Method not allowed");
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(RENDERER_ROOT, relativePath);
  if (filePath !== RENDERER_ROOT && !filePath.startsWith(RENDERER_ROOT + path.sep)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    }).end(content);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      response.writeHead(404).end("Not found");
      return;
    }
    throw error;
  }
}

function createBrowserPreviewServer({
  outputRoot = OUTPUT_ROOT,
  piService = createPiAppService({ outputRoot }),
  heartbeatIntervalMs = 15000,
} = {}) {
  return createServer((request, response) => {
    handleRequest(request, response, piService, outputRoot, heartbeatIntervalMs).catch((error) => {
      console.error("Browser preview request failed:", error);
      if (!response.headersSent) {
        response.writeHead(500).end("Internal server error");
      } else {
        response.destroy(error);
      }
    });
  });
}

if (require.main === module) {
  const server = createBrowserPreviewServer();
  server.listen(PORT, HOST, () => {
    console.log(`BYA workflow preview running at http://${HOST}:${PORT}`);
  });
}

module.exports = { createBrowserPreviewServer };
