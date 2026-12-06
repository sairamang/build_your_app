const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createProjectFiles, generateTestProject } = require("./project-generator");

const plan = {
  purpose: "A shop order tracker",
  users: "Shop owners",
  actions: ["Record an order"],
  screens: [{ name: "Orders", description: "Review customer orders." }]
};

test("creates JavaScript and Python local web app projects from a plan", () => {
  const javascriptFiles = createProjectFiles(plan, "javascript");
  const pythonFiles = createProjectFiles(plan, "python");

  assert.ok(javascriptFiles["server.js"]);
  assert.ok(javascriptFiles["package.json"]);
  assert.ok(pythonFiles["app.py"]);
  assert.equal(pythonFiles["package.json"], undefined);
  assert.deepEqual(JSON.parse(javascriptFiles["public/plan.json"]), plan);
  assert.match(javascriptFiles["public/app.js"], /textContent/);
  assert.match(javascriptFiles["README.md"], /not an AI-generated implementation/);
});

test("rejects unsupported language and incomplete plans", () => {
  assert.throws(() => createProjectFiles(plan, "ruby"), /Choose either javascript or python/);
  assert.throws(() => createProjectFiles({ ...plan, purpose: "" }, "javascript"), /must include a purpose/);
  assert.throws(() => createProjectFiles({ ...plan, screens: ["Orders"] }, "python"), /list of screens/);
});

test("writes a project without overwriting existing output files", async (t) => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "bya-generator-"));
  t.after(() => fs.rm(tempDirectory, { recursive: true, force: true }));

  const outputPath = path.join(tempDirectory, "generated");
  await generateTestProject(plan, "python", outputPath);
  assert.equal(await fs.readFile(path.join(outputPath, "app.py"), "utf8").then(Boolean), true);

  await assert.rejects(
    generateTestProject(plan, "javascript", outputPath),
    /must be empty/
  );
  assert.equal(await fs.readFile(path.join(outputPath, "app.py"), "utf8").then(Boolean), true);
});
