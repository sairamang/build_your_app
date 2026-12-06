const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  createMemoryCredentialStore,
  createPiAppService,
  isFreeTextModel,
  parseGeneratedSources,
} = require("./pi-app-service");

const approvedPlan = {
  purpose: "Track neighborhood shop orders",
  users: "Shop owners",
  actions: ["Record an order"],
  screens: [{ name: "Orders", description: "Review orders." }],
  approvedAt: "2026-01-01T00:00:00.000Z",
  language: "en",
};

function freeModel(id = "test/free:free") {
  return {
    id,
    name: "Free test model",
    provider: "openrouter",
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
}

function createFakeSdk({
  generatedText,
  availableModels,
  runtimeOptionsReceived,
  sessionOptionsReceived,
  eventTracking = {},
  promptBehavior,
  sessionManagerTracking = {},
  promptTracking = [],
}) {
  const runtime = {
    async setRuntimeApiKey(providerId, key) {
      assert.equal(providerId, "openrouter");
      assert.equal(key, "test-secret-key");
    },
    async refresh() {
      return { aborted: false, errors: new Map() };
    },
    async getAvailable(providerId) {
      assert.equal(providerId, "openrouter");
      return availableModels;
    },
    async removeRuntimeApiKey() {},
  };

  return {
    ModelRuntime: {
      async create(options) {
        Object.assign(runtimeOptionsReceived, options);
        return runtime;
      },
    },
    SessionManager: {
      inMemory() {
        return {};
      },
      create(cwd, sessionDir) {
        const manager = {
          cwd,
          sessionDir,
          sessionFile: path.join(sessionDir, "persistent-session.jsonl"),
          type: "create",
        };
        sessionManagerTracking.calls = [...(sessionManagerTracking.calls || []), manager];
        return manager;
      },
      open(sessionFile, sessionDir, cwd) {
        const manager = { cwd, sessionDir, sessionFile, type: "open" };
        sessionManagerTracking.calls = [...(sessionManagerTracking.calls || []), manager];
        return manager;
      },
    },
    async createAgentSession(options) {
      Object.assign(sessionOptionsReceived, options);
      if (options.sessionManager.sessionFile) {
        await fs.mkdir(options.sessionManager.sessionDir, { recursive: true });
        await fs.writeFile(options.sessionManager.sessionFile, "", { flag: "a" });
      }
      let listener;
      return {
        session: {
          sessionFile: options.sessionManager.sessionFile,
          async prompt(prompt) {
            promptTracking.push(prompt);
            assert.match(
              prompt,
              /Track neighborhood shop orders|OpenRouter connection works|User-requested changes/
            );
            if (promptBehavior) return promptBehavior();
            if (generatedText) {
              listener({
                type: "message_update",
                assistantMessageEvent: { type: "text_delta", delta: '{"app.js":' },
              });
            }
          },
          subscribe(callback) {
            listener = callback;
            eventTracking.subscribed = true;
            return () => {
              eventTracking.unsubscribed = true;
            };
          },
          getLastAssistantText() {
            return generatedText;
          },
          async abort() {
            eventTracking.aborted = true;
          },
          dispose() {},
        },
      };
    },
  };
}

test("uses OpenRouter PKCE, filters free models, and saves generated files without running them", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-generated-apps-"));
  t.after(() => fs.rm(outputRoot, { recursive: true, force: true }));

  const runtimeOptionsReceived = {};
  const sessionOptionsReceived = {};
  const eventTracking = {};
  const progressEvents = [];
  const availableModels = [
    freeModel(),
    freeModel("openrouter/auto"),
    {
      ...freeModel("test/paid"),
      cost: { input: 0.1, output: 0.2, cacheRead: 0, cacheWrite: 0 },
    },
  ];
  const generatedText = JSON.stringify({
    "app.js": "document.querySelector('#app').textContent = 'Orders';",
    "styles.css": "#app { color: #172033; }",
  });
  const sdk = createFakeSdk({
    generatedText,
    availableModels,
    runtimeOptionsReceived,
    sessionOptionsReceived,
    eventTracking,
  });
  let tokenExchangeBody;
  const fixedRandomBytes = Buffer.alloc(32, 7);
  const service = createPiAppService({
    outputRoot,
    sessionRoot: path.join(outputRoot, "private-sessions"),
    loadSdk: async () => sdk,
    randomBytesImpl: () => fixedRandomBytes,
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://openrouter.ai/api/v1/auth/keys");
      tokenExchangeBody = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ key: "test-secret-key" }) };
    },
  });

  const login = await service.startOpenRouterLogin();
  const authorizationUrl = new URL(login.authorizationUrl);
  const verifier = fixedRandomBytes.toString("base64url");
  assert.equal(authorizationUrl.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    authorizationUrl.searchParams.get("code_challenge"),
    createHash("sha256").update(verifier).digest("base64url")
  );
  assert.equal(authorizationUrl.searchParams.has("callback_url"), false);
  assert.equal(login.expiresInSeconds, 600);

  const loginStatus = await service.exchangeOpenRouterCode("one-time-code");
  assert.equal(tokenExchangeBody.code, "one-time-code");
  assert.equal(tokenExchangeBody.code_verifier, verifier);
  assert.deepEqual(loginStatus.models.map((model) => model.id), ["test/free:free"]);
  assert.equal(runtimeOptionsReceived.modelsPath, null);
  assert.ok(runtimeOptionsReceived.credentials);
  assert.equal(JSON.stringify(service.getStatus()).includes("test-secret-key"), false);

  const generatedApp = await service.generateApp(
    approvedPlan,
    "test/free:free",
    (event) => progressEvents.push(event)
  );
  const relativePath = path.relative(outputRoot, generatedApp.outputPath);
  assert.ok(relativePath && !relativePath.startsWith(".."));
  assert.equal(await fs.readFile(path.join(generatedApp.outputPath, "app.js"), "utf8"), JSON.parse(generatedText)["app.js"]);
  assert.equal(generatedApp.projectId, path.basename(generatedApp.outputPath));
  assert.match(
    await fs.readFile(path.join(generatedApp.outputPath, "index.html"), "utf8"),
    /connect-src 'self'/
  );
  assert.equal(sessionOptionsReceived.noTools, "all");
  assert.equal(sessionOptionsReceived.sessionManager.type, "create");
  assert.equal(sessionOptionsReceived.sessionManager.cwd, generatedApp.outputPath);
  assert.ok(await fs.stat(sessionOptionsReceived.sessionManager.sessionFile));
  assert.equal((await fs.stat(path.join(outputRoot, "private-sessions"))).mode & 0o777, 0o700);
  assert.equal(
    (await fs.stat(path.dirname(sessionOptionsReceived.sessionManager.sessionFile))).mode & 0o777,
    0o700
  );
  assert.equal(
    (await fs.stat(path.join(outputRoot, "private-sessions", `${generatedApp.projectId}.json`))).mode & 0o777,
    0o600
  );
  assert.equal(sessionOptionsReceived.model.id, "test/free:free");
  assert.equal(eventTracking.subscribed, true);
  assert.equal(eventTracking.unsubscribed, true);
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressSendingPlan"
  ));
  assert.ok(progressEvents.some((event) =>
    event.type === "text_delta" && event.text === '{"app.js":'
  ));
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressComplete"
  ));
});

test("rejects paid, tier-priced, and unknown-cost models from the free catalog", () => {
  assert.equal(isFreeTextModel(freeModel()), true);
  assert.equal(isFreeTextModel({
    ...freeModel(),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tiers: [
      { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, inputTokensAbove: 1000 },
      { input: 0.01, output: 0, cacheRead: 0, cacheWrite: 0, inputTokensAbove: 2000 },
    ] },
  }), false);
  assert.equal(isFreeTextModel({ ...freeModel(), cost: undefined }), false);
  assert.equal(isFreeTextModel(freeModel("openrouter/auto")), false);
  assert.equal(isFreeTextModel(freeModel("openrouter/free")), false);
});

test("reports when Pi returns no text instead of leaving a blank response preview", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-empty-pi-response-"));
  t.after(() => fs.rm(outputRoot, { recursive: true, force: true }));
  const sdk = createFakeSdk({
    generatedText: "",
    availableModels: [freeModel()],
    runtimeOptionsReceived: {},
    sessionOptionsReceived: {},
  });
  const service = createPiAppService({
    outputRoot,
    sessionRoot: path.join(outputRoot, "private-sessions"),
    loadSdk: async () => sdk,
    randomBytesImpl: () => Buffer.alloc(32, 3),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ key: "test-secret-key" }),
    }),
  });
  await service.startOpenRouterLogin();
  await service.exchangeOpenRouterCode("one-time-code");
  const progressEvents = [];

  await assert.rejects(
    service.generateApp(approvedPlan, "test/free:free", (event) => progressEvents.push(event)),
    /no text response/
  );
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressNoResponse"
  ));
  assert.deepEqual(
    (await fs.readdir(outputRoot)).filter((name) => name !== "private-sessions"),
    []
  );
  assert.deepEqual(await fs.readdir(path.join(outputRoot, "private-sessions")), []);
});

test("waits for Pi responses without automatically aborting the session", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-pi-wait-"));
  t.after(() => fs.rm(outputRoot, { recursive: true, force: true }));
  const eventTracking = {};
  let resolvePrompt;
  const pendingPrompt = new Promise((resolve) => {
    resolvePrompt = resolve;
  });
  const generatedText = JSON.stringify({
    "app.js": "document.querySelector('#app').textContent = 'Orders';",
    "styles.css": "#app { color: #172033; }",
  });
  const sdk = createFakeSdk({
    generatedText,
    availableModels: [freeModel()],
    runtimeOptionsReceived: {},
    sessionOptionsReceived: {},
    eventTracking,
    promptBehavior: () => pendingPrompt,
  });
  const service = createPiAppService({
    outputRoot,
    sessionRoot: path.join(outputRoot, "private-sessions"),
    loadSdk: async () => sdk,
    randomBytesImpl: () => Buffer.alloc(32, 4),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ key: "test-secret-key" }),
    }),
  });
  await service.startOpenRouterLogin();
  await service.exchangeOpenRouterCode("one-time-code");
  const progressEvents = [];

  const generation = service.generateApp(
    approvedPlan,
    "test/free:free",
    (event) => progressEvents.push(event)
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(eventTracking.aborted, undefined);
  resolvePrompt();
  await generation;
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressWaiting"
  ));
});

test("tests OpenRouter with a plain Pi prompt and does not create project files", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-pi-model-test-"));
  t.after(() => fs.rm(outputRoot, { recursive: true, force: true }));
  const sessionOptionsReceived = {};
  const eventTracking = {};
  const sdk = createFakeSdk({
    generatedText: "OpenRouter connection works.",
    availableModels: [freeModel()],
    runtimeOptionsReceived: {},
    sessionOptionsReceived,
    eventTracking,
  });
  const service = createPiAppService({
    outputRoot,
    sessionRoot: path.join(outputRoot, "private-sessions"),
    loadSdk: async () => sdk,
    randomBytesImpl: () => Buffer.alloc(32, 5),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ key: "test-secret-key" }),
    }),
  });
  await service.startOpenRouterLogin();
  await service.exchangeOpenRouterCode("one-time-code");
  const progressEvents = [];

  const result = await service.testModel(
    "test/free:free",
    (event) => progressEvents.push(event)
  );

  assert.deepEqual(result, {
    modelId: "test/free:free",
    response: "OpenRouter connection works.",
  });
  assert.equal(sessionOptionsReceived.noTools, "all");
  assert.equal(sessionOptionsReceived.model.id, "test/free:free");
  assert.equal(eventTracking.subscribed, true);
  assert.equal(eventTracking.unsubscribed, true);
  assert.deepEqual(await fs.readdir(outputRoot), []);
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressSendingTestPrompt"
  ));
});

test("applies a Pi edit only to the selected generated project files", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-pi-edit-"));
  t.after(() => fs.rm(outputRoot, { recursive: true, force: true }));
  const projectId = "test-order-app-123";
  const projectPath = path.join(outputRoot, projectId);
  await fs.mkdir(projectPath);
  await fs.writeFile(path.join(projectPath, "app.js"), "old app source");
  await fs.writeFile(path.join(projectPath, "styles.css"), "old app styles");

  const revisedSources = {
    "app.js": "document.querySelector('#app').textContent = 'Updated orders';",
    "styles.css": "updated app styles",
  };
  const sdk = createFakeSdk({
    generatedText: JSON.stringify(revisedSources),
    availableModels: [freeModel()],
    runtimeOptionsReceived: {},
    sessionOptionsReceived: {},
  });
  const service = createPiAppService({
    outputRoot,
    sessionRoot: path.join(outputRoot, "private-sessions"),
    loadSdk: async () => sdk,
    randomBytesImpl: () => Buffer.alloc(32, 6),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ key: "test-secret-key" }),
    }),
  });
  await service.startOpenRouterLogin();
  await service.exchangeOpenRouterCode("one-time-code");
  const progressEvents = [];

  const result = await service.editGeneratedApp(
    projectId,
    "Add an order total to the details screen.",
    "test/free:free",
    (event) => progressEvents.push(event)
  );

  assert.deepEqual(result, { projectId });
  assert.equal(await fs.readFile(path.join(projectPath, "app.js"), "utf8"), revisedSources["app.js"]);
  assert.equal(await fs.readFile(path.join(projectPath, "styles.css"), "utf8"), revisedSources["styles.css"]);
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressSendingEdit"
  ));
  assert.ok(progressEvents.some((event) =>
    event.type === "stage" && event.key === "piProgressEditComplete"
  ));
});

test("reopens the same persisted Pi session for edits after a service restart", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-pi-persistent-output-"));
  const sessionRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-pi-persistent-sessions-"));
  t.after(async () => Promise.all([
    fs.rm(outputRoot, { recursive: true, force: true }),
    fs.rm(sessionRoot, { recursive: true, force: true }),
  ]));

  const sessionManagerTracking = {};
  const promptTracking = [];
  const availableModels = [freeModel()];
  const initialSources = {
    "app.js": "document.querySelector('#app').textContent = 'Orders';",
    "styles.css": "#app { color: #172033; }",
  };
  const createService = (generatedText) => createPiAppService({
    outputRoot,
    sessionRoot,
    loadSdk: async () => createFakeSdk({
      generatedText,
      availableModels,
      runtimeOptionsReceived: {},
      sessionOptionsReceived: {},
      sessionManagerTracking,
      promptTracking,
    }),
    randomBytesImpl: () => Buffer.alloc(32, 9),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ key: "test-secret-key" }),
    }),
  });
  const connect = async (service) => {
    await service.startOpenRouterLogin();
    await service.exchangeOpenRouterCode("one-time-code");
  };

  const firstService = createService(JSON.stringify(initialSources));
  await connect(firstService);
  const generated = await firstService.generateApp(approvedPlan, "test/free:free");
  const initialSession = sessionManagerTracking.calls[0];
  assert.equal(initialSession.type, "create");
  assert.ok(await fs.stat(initialSession.sessionFile));

  const revisedSources = {
    "app.js": "document.querySelector('#app').textContent = 'Orders with totals';",
    "styles.css": "#app { color: #26364a; }",
  };
  const restartedService = createService(JSON.stringify(revisedSources));
  await connect(restartedService);
  await restartedService.editGeneratedApp(
    generated.projectId,
    "Show order totals.",
    "test/free:free"
  );

  assert.equal(sessionManagerTracking.calls.length, 2);
  assert.equal(sessionManagerTracking.calls[1].type, "open");
  assert.equal(sessionManagerTracking.calls[1].sessionFile, initialSession.sessionFile);
  assert.equal(sessionManagerTracking.calls[1].cwd, generated.outputPath);
  assert.match(promptTracking[1], /Show order totals/);
  assert.match(promptTracking[1], /document\.querySelector\('#app'\)\.textContent = 'Orders';/);
  assert.equal(
    await fs.readFile(path.join(generated.outputPath, "app.js"), "utf8"),
    revisedSources["app.js"]
  );
});

test("rejects generated-app edit paths and blank feedback", async (t) => {
  const outputRoot = await fs.mkdtemp(path.join(os.tmpdir(), "bya-pi-edit-validation-"));
  t.after(() => fs.rm(outputRoot, { recursive: true, force: true }));
  const service = createPiAppService({ outputRoot });

  await assert.rejects(
    service.editGeneratedApp("../outside", "Change the app", "test/free:free"),
    (error) => error.statusCode === 400
  );
  await assert.rejects(
    service.editGeneratedApp("valid-project", " ", "test/free:free"),
    (error) => error.statusCode === 400
  );
});

test("parses generated project JSON wrapped in a Markdown code fence", () => {
  const sources = {
    "app.js": "document.querySelector('#app').textContent = 'Orders';",
    "styles.css": "#app { color: #172033; }",
  };
  const response = `Here are the requested files:\n\`\`\`json\n${JSON.stringify(sources)}\n\`\`\``;

  assert.deepEqual(parseGeneratedSources(response), sources);
});

test("decodes double-escaped generated files and rejects invalid JavaScript", () => {
  const sources = {
    "app.js": "document.querySelector('#app').textContent = 'Orders';\nconsole.log('ready\\n');",
    "styles.css": "#app {\n  color: #172033;\n}",
  };
  const escapedSources = Object.fromEntries(
    Object.entries(sources).map(([name, content]) => [name, content.replace(/\n/g, "\\n")])
  );

  assert.deepEqual(parseGeneratedSources(JSON.stringify(escapedSources)), sources);
  assert.throws(
    () => parseGeneratedSources(JSON.stringify({
      "app.js": "this is not valid JavaScript",
      "styles.css": "",
    })),
    /invalid JavaScript for app\.js/
  );
});

test("rejects expired OpenRouter authorization codes", async () => {
  let time = 0;
  const service = createPiAppService({
    outputRoot: path.join(os.tmpdir(), "bya-unused-output"),
    now: () => time,
    randomBytesImpl: () => Buffer.alloc(32, 1),
    fetchImpl: async () => {
      throw new Error("An expired code must not be exchanged.");
    },
  });

  await service.startOpenRouterLogin();
  time = 10 * 60 * 1000;
  await assert.rejects(service.exchangeOpenRouterCode("expired-code"), /authorization expired/);
});

test("reports invalid OpenRouter codes and unapproved plans as client errors", async () => {
  const service = createPiAppService({
    outputRoot: path.join(os.tmpdir(), "bya-unused-output"),
  });

  await assert.rejects(
    service.exchangeOpenRouterCode(" "),
    (error) => error.statusCode === 400
  );
  await assert.rejects(
    service.generateApp({ ...approvedPlan, approvedAt: undefined }, "test/free:free"),
    (error) => error.statusCode === 400
  );
});

test("Pi runtime API keys stay out of credential storage", async () => {
  const { ModelRuntime } = await import("@earendil-works/pi-coding-agent");
  const credentials = createMemoryCredentialStore();
  const runtime = await ModelRuntime.create({
    credentials,
    modelsPath: null,
    allowModelNetwork: false,
    refreshOnCreate: false,
  });

  try {
    await runtime.setRuntimeApiKey("openrouter", "test-runtime-key");
    assert.equal(runtime.getProviderAuthStatus("openrouter").source, "runtime");
    assert.equal(await credentials.read("openrouter"), undefined);

    await runtime.removeRuntimeApiKey("openrouter");
    assert.equal(runtime.getProviderAuthStatus("openrouter").configured, false);
  } finally {
    await runtime.settleCredentialWrites();
  }
});
