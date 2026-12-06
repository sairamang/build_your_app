const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, readFile, rm, writeFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { createBrowserPreviewServer } = require("../scripts/start-browser-preview");

async function startPreviewServer(t, piService, outputRoot, heartbeatIntervalMs) {
  const server = createBrowserPreviewServer({ piService, outputRoot, heartbeatIntervalMs });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test("serves the BYA workflow and browser-backed plan APIs", async (t) => {
  const baseUrl = await startPreviewServer(t);

  const pageResponse = await fetch(baseUrl);
  assert.equal(pageResponse.status, 200);
  const page = await pageResponse.text();
  assert.match(page, /Build Your App/);
  assert.match(page, /browser-bridge\.js/);

  const localeResponse = await fetch(`${baseUrl}/api/get-locale`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "hi" }),
  });
  assert.equal(localeResponse.status, 200);
  assert.equal((await localeResponse.json()).ui.appName, "अपना ऐप बनाएं");

  const planResponse = await fetch(`${baseUrl}/api/create-plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language: "en",
      answers: {
        idea: "Track neighborhood shop orders",
        people: "Shop owners",
        mainAction: "record an order",
      },
    }),
  });
  assert.equal(planResponse.status, 200);
  const plan = await planResponse.json();
  assert.equal(plan.purpose, "Track neighborhood shop orders");
  assert.equal(plan.users, "Shop owners");
  assert.ok(plan.actions.length > 0);

  const testModeResponse = await fetch(`${baseUrl}/api/is-test-mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.deepEqual(await testModeResponse.json(), { isTestMode: true });
});

test("returns a client error for an invalid plan request", async (t) => {
  const baseUrl = await startPreviewServer(t);
  const response = await fetch(`${baseUrl}/api/create-plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "en", answers: { idea: " " } }),
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /describe your app idea/);
});

test("routes browser preview Pi status and authorization requests", async (t) => {
  const piService = {
    getStatus: () => ({ connected: false, models: [], outputRoot: "/tmp/bya-apps" }),
    startOpenRouterLogin: async () => ({
      authorizationUrl: "https://openrouter.ai/auth?code_challenge=test",
      expiresInSeconds: 600,
    }),
  };
  const baseUrl = await startPreviewServer(t, piService);

  const statusResponse = await fetch(`${baseUrl}/api/pi-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.deepEqual(await statusResponse.json(), {
    connected: false,
    models: [],
    outputRoot: "/tmp/bya-apps",
  });

  const authResponse = await fetch(`${baseUrl}/api/pi-auth-start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(authResponse.status, 200);
  assert.match((await authResponse.json()).authorizationUrl, /^https:\/\/openrouter\.ai\/auth/);
});

test("streams Pi generation progress and completion to the browser", async (t) => {
  const piService = {
    async generateApp(_plan, _modelId, onProgress) {
      onProgress({ type: "stage", key: "piProgressStartingPi", values: { model: "Test model" } });
      onProgress({ type: "text_delta", text: '{"app.js":' });
      return { outputPath: "/tmp/bya-apps/test-app" };
    },
  };
  const baseUrl = await startPreviewServer(t, piService);
  const response = await fetch(`${baseUrl}/api/pi-generate-app`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan: {}, modelId: "test/free:free" }),
  });
  const stream = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  assert.match(stream, /"key":"piProgressStartingPi"/);
  assert.match(stream, /"text":"\{\\"app\.js\\":"/);
  assert.match(stream, /"type":"complete"/);
  assert.match(stream, /"outputPath":"\/tmp\/bya-apps\/test-app"/);
});

test("keeps the Pi event stream alive while the model is thinking", async (t) => {
  const piService = {
    async generateApp() {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { outputPath: "/tmp/bya-apps/test-app" };
    },
  };
  const baseUrl = await startPreviewServer(t, piService, undefined, 5);
  const response = await fetch(`${baseUrl}/api/pi-generate-app`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan: {}, modelId: "test/free:free" }),
  });
  const stream = await response.text();

  assert.equal(response.status, 200);
  assert.match(stream, /: keepalive/);
  assert.match(stream, /"type":"complete"/);
});

test("streams Pi edit requests through the generated-app API", async (t) => {
  const piService = {
    async editGeneratedApp(projectId, request, modelId, onProgress) {
      assert.equal(projectId, "shop-order-app-123");
      assert.equal(request, "Add an order total.");
      assert.equal(modelId, "test/free:free");
      onProgress({ type: "stage", key: "piProgressSendingEdit" });
      onProgress({ type: "text_delta", text: "Revising the order details." });
      return { projectId };
    },
  };
  const baseUrl = await startPreviewServer(t, piService);
  const response = await fetch(`${baseUrl}/api/pi-edit-app`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId: "shop-order-app-123",
      request: "Add an order total.",
      modelId: "test/free:free",
    }),
  });
  const stream = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  assert.match(stream, /"key":"piProgressSendingEdit"/);
  assert.match(stream, /"text":"Revising the order details\."/);
  assert.match(stream, /"projectId":"shop-order-app-123"/);
});

test("serves generated projects from the configured output root", async (t) => {
  const outputRoot = await mkdtemp(path.join(os.tmpdir(), "bya-preview-projects-"));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));
  const projectPath = path.join(outputRoot, "shop-order-app-123");
  await mkdir(projectPath);
  await writeFile(path.join(projectPath, "index.html"), "<main>Generated preview</main>");
  await writeFile(path.join(projectPath, "app.js"), "document.body.dataset.ready = 'true';");
  await writeFile(path.join(projectPath, "build-flow.css"), ".stage { color: blue; }");
  const baseUrl = await startPreviewServer(t, {}, outputRoot);

  const page = await fetch(`${baseUrl}/generated-apps/shop-order-app-123/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Generated preview/);

  const appScript = await fetch(`${baseUrl}/generated-apps/shop-order-app-123/app.js`);
  assert.equal(appScript.status, 200);
  assert.match(await appScript.text(), /dataset\.ready/);

  const traversal = await fetch(`${baseUrl}/generated-apps/..%2Fsecret.txt`);
  assert.equal(traversal.status, 404);
});

test("streams a direct Pi model connection test without app generation", async (t) => {
  const piService = {
    async testModel(modelId, onProgress) {
      assert.equal(modelId, "test/free:free");
      onProgress({ type: "stage", key: "piProgressSendingTestPrompt" });
      onProgress({ type: "text_delta", text: "Connection works." });
      return { modelId, response: "Connection works." };
    },
  };
  const baseUrl = await startPreviewServer(t, piService);
  const response = await fetch(`${baseUrl}/api/pi-test-model`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelId: "test/free:free" }),
  });
  const stream = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  assert.match(stream, /"key":"piProgressSendingTestPrompt"/);
  assert.match(stream, /"text":"Connection works\."/);
  assert.match(stream, /"type":"complete"/);
  assert.match(stream, /"response":"Connection works\."/);
});

test("browser bridge parses Pi progress from split SSE chunks", async () => {
  const progress = { type: "stage", key: "piProgressSendingPlan" };
  const completion = { type: "complete", result: { outputPath: "/tmp/bya-apps/test-app" } };
  const serialized = `data: ${JSON.stringify(progress)}\n\ndata: ${JSON.stringify(completion)}\n\n`;
  const splitAt = serialized.indexOf('"type":"complete"');
  const chunks = [
    new TextEncoder().encode(serialized.slice(0, splitAt + 5)),
    new TextEncoder().encode(serialized.slice(splitAt + 5)),
  ];
  const body = new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  const context = {
    window: {},
    TextDecoder,
    fetch: async (url, options) => {
      assert.equal(url, "/api/pi-generate-app");
      assert.equal(options.method, "POST");
      return new Response(body, {
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      });
    },
  };
  const bridge = await readFile(path.join(__dirname, "renderer/browser-bridge.js"), "utf8");
  vm.runInNewContext(bridge, context);
  const receivedProgress = [];

  const result = await context.window.bya.generateApp(
    { purpose: "Test" },
    "test/free:free",
    (event) => receivedProgress.push(event)
  );

  assert.deepEqual(JSON.parse(JSON.stringify(receivedProgress)), [progress]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), completion.result);
});
