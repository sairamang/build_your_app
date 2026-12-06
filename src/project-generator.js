const fs = require("node:fs/promises");
const path = require("node:path");

const APP_FILES = {
  "public/index.html": `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Your app preview</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <main class="shell">
      <header>
        <p class="eyebrow">Your app preview</p>
        <h1 id="purpose">Loading your app...</h1>
        <p id="users"></p>
      </header>
      <section>
        <h2>Things to do</h2>
        <ul id="actions"></ul>
      </section>
      <section>
        <h2>App screens</h2>
        <ol id="screens"></ol>
      </section>
      <p id="error" role="alert"></p>
    </main>
    <script src="/app.js"></script>
  </body>
</html>
`,
  "public/styles.css": `:root {
  color: #172033;
  background: #f4f7fb;
  font-family: "Segoe UI", Arial, sans-serif;
}

* { box-sizing: border-box; }

body { margin: 0; padding: 32px 16px; }

.shell {
  max-width: 760px;
  margin: 0 auto;
  padding: 32px;
  border: 1px solid #dde4ed;
  border-radius: 18px;
  background: white;
  box-shadow: 0 12px 35px rgba(36, 56, 82, 0.07);
}

.eyebrow { color: #1d5cbb; font-weight: 700; text-transform: uppercase; }

h1 { line-height: 1.2; }

section { margin-top: 32px; }

li { margin: 12px 0; line-height: 1.5; }

label { display: flex; align-items: flex-start; gap: 10px; }

input { margin-top: 4px; }

#error { color: #b42318; }
`,
  "public/app.js": `const purpose = document.querySelector("#purpose");
const users = document.querySelector("#users");
const actions = document.querySelector("#actions");
const screens = document.querySelector("#screens");
const error = document.querySelector("#error");

async function loadPlan() {
  try {
    const response = await fetch("/plan.json");
    if (!response.ok) throw new Error("Could not load the app plan.");
    const plan = await response.json();

    purpose.textContent = plan.purpose;
    users.textContent = \`For: \${plan.users}\`;

    plan.actions.forEach((action, index) => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = localStorage.getItem(\`action-\${index}\`) === "done";
      checkbox.addEventListener("change", () => {
        localStorage.setItem(\`action-\${index}\`, checkbox.checked ? "done" : "todo");
      });
      label.append(checkbox, document.createTextNode(action));
      item.append(label);
      actions.append(item);
    });

    plan.screens.forEach((screen) => {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      const description = document.createElement("p");
      name.textContent = screen.name;
      description.textContent = screen.description;
      item.append(name, description);
      screens.append(item);
    });
  } catch (loadError) {
    error.textContent = loadError.message;
  }
}

loadPlan();
`,
};

const NODE_FILES = {
  "package.json": JSON.stringify({
    name: "bya-test-app",
    version: "1.0.0",
    private: true,
    scripts: { start: "node server.js" },
  }, null, 2) + "\n",
  "server.js": `"use strict";

const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const host = "127.0.0.1";
const port = Number(process.env.PORT || 4173);
const root = path.join(__dirname, "public");
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = createServer(async (request, response) => {
  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET" }).end("Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, \`http://\${host}\`).pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(root, relativePath);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    }).end(content);
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "EISDIR") {
      response.writeHead(500).end("Could not read the requested file");
      return;
    }
    response.writeHead(404).end("Not found");
  }
});

server.listen(port, host, () => {
  console.log(\`Test app running at http://\${host}:\${port}\`);
});
`,
};

const PYTHON_FILES = {
  "app.py": `from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os

HOST = "127.0.0.1"
PORT = int(os.environ.get("PORT", "4173"))
PUBLIC_DIR = Path(__file__).parent / "public"
handler = partial(SimpleHTTPRequestHandler, directory=str(PUBLIC_DIR))

if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), handler)
    print(f"Test app running at http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
`,
};

function validatePlan(plan) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    throw new TypeError("An approved plan object is required.");
  }
  if (typeof plan.purpose !== "string" || !plan.purpose.trim()) {
    throw new TypeError("The approved plan must include a purpose.");
  }
  if (typeof plan.users !== "string" || !plan.users.trim()) {
    throw new TypeError("The approved plan must include its users.");
  }
  if (!Array.isArray(plan.actions) || !plan.actions.every((item) => typeof item === "string")) {
    throw new TypeError("The approved plan must include a list of actions.");
  }
  if (!Array.isArray(plan.screens) || !plan.screens.every((screen) =>
    screen && typeof screen.name === "string" && typeof screen.description === "string"
  )) {
    throw new TypeError("The approved plan must include a list of screens.");
  }
}

function createProjectFiles(plan, language) {
  validatePlan(plan);
  const normalizedLanguage = language === "js" ? "javascript" : language;
  if (!["javascript", "python"].includes(normalizedLanguage)) {
    throw new TypeError("Choose either javascript or python.");
  }

  const files = {
    ...APP_FILES,
    "public/plan.json": JSON.stringify({
      purpose: plan.purpose,
      users: plan.users,
      actions: plan.actions,
      screens: plan.screens,
    }, null, 2) + "\n",
    "README.md": "",
  };
  const runtimeFiles = normalizedLanguage === "javascript" ? NODE_FILES : PYTHON_FILES;
  Object.assign(files, runtimeFiles);
  files["README.md"] = `# BYA local test app

This is a small local web-app preview generated from an approved BYA plan. It is a test scaffold, not an AI-generated implementation.

## Run

${normalizedLanguage === "javascript"
    ? "Run `npm start` with Node.js installed."
    : "Run `python app.py` with Python 3 installed."}

Then open <http://127.0.0.1:4173>. Press Ctrl+C in the terminal to stop the server.
`;
  return files;
}

async function generateTestProject(plan, language, outputDirectory) {
  const files = createProjectFiles(plan, language);
  const outputPath = path.resolve(outputDirectory);
  let directoryExists = false;

  try {
    const stat = await fs.lstat(outputPath);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("The output path must be a regular directory, not a file or symbolic link.");
    }
    directoryExists = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  if (directoryExists && (await fs.readdir(outputPath)).length > 0) {
    throw new Error("The output directory must be empty to avoid overwriting existing files.");
  }

  await fs.mkdir(outputPath, { recursive: true });
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(outputPath, relativePath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, { flag: "wx" });
  }

  return outputPath;
}

module.exports = { createProjectFiles, generateTestProject };
