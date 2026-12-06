# BYA Desktop Prototype

BYA is a desktop prototype for turning an idea into a plain-language app plan.

## Run

```bash
npm install
npm start
```

The prototype includes English, Hindi, and Tamil UI and plan generation, plus idea entry, guided questions, plan review and revision, approval, and local saving of the approved plan. Hindi and Tamil copy is a draft and needs native-speaker review before being treated as fully supported.

## Test

```bash
npm test
```

## Preview the BYA workflow in a browser

The actual BYA planning workflow can be previewed in a browser during development:

```bash
npm run start:browser
```

Open <http://127.0.0.1:4174> in VS Code's Simple Browser. In Codespaces, forward port 4174 in the **Ports** panel and open its forwarded URL.

After approving a plan, choose **Connect OpenRouter**, authorize in the opened OpenRouter page, and paste its one-time code back into BYA. This headless PKCE flow keeps the resulting key in the preview server's memory only; stopping the server clears it. The key remains active in your OpenRouter account until you revoke it there.

Choose a model with an explicit `:free` model ID, then select **Generate app with Pi**. The preview refreshes the model catalog before generation and allows only text models whose current catalog prices are all zero; routing aliases such as Auto Router are excluded because they don't guarantee a free underlying model. Model pricing and free availability can change; check OpenRouter's current terms. Generated files are written, but not run, under `test-output/generated-apps` by default. Configure another output root when starting the preview:

```bash
BYA_OUTPUT_DIR="$HOME/BYA-generated-apps" npm run start:browser
```

During generation, the preview shows each processing stage, elapsed wait time, and streams Pi's response text. Server-sent progress streams send keep-alive heartbeats while the model is thinking. Model requests continue until the SDK returns or reports an error; BYA does not automatically abort them after a fixed duration. Pi has no shell, browser, or file tools enabled; it creates files only from the approved plan, and the generated app is not executed.

Open the generated project using the **Open generated preview** link. Its app preview is served from the same BYA preview origin so the Stage 3 edit-request flow can send feedback and the current source to Pi. Pi can revise `app.js` and `styles.css`; the preview reloads only when you choose to load the updated version. OpenRouter must remain connected while edits are requested. Generated code is saved but never run by the BYA server.

Pi's file-backed conversation is resumed for follow-up edits, including after restarting the preview server. Session transcripts and their project index are stored outside the generated apps under `~/.bya/pi-sessions` (or `BYA_PI_SESSION_DIR` if configured), in a private directory; they are not served to the browser. History can contain the approved plan, edit requests, and generated source. The OpenRouter key is not stored there, so reconnect OpenRouter after a server restart. Projects created before this persistence feature start a saved conversation on their first edit, seeded with their current source.

To check OpenRouter/Pi without generating an app, run this while the preview is connected. It sends a short text-only prompt to the selected free model and writes no files:

```bash
node scripts/pi-model-check.js --model google/gemma-4-31b-it:free
```

The server creates a new subfolder for each generated app and does not overwrite existing projects. Review the generated source before opening or running it. Pi generation is available only in this development browser preview, not in the packaged Electron app.

## Test generated web apps in VS Code

The local test generator creates a small web-app preview from an approved plan in either JavaScript (Node.js) or Python. It does not call an AI model and is only a scaffold for testing the plan-to-project workflow; it is not the final app-building implementation.

Run `npm start` while developing, complete and approve a plan, then use **Download plan for test app** on the approval screen. That development-only button is hidden in the packaged app. Generate either version into an empty folder, replacing the sample JSON path with the downloaded plan:

```bash
npm run generate:test-app -- --language javascript --plan examples/sample-approved-plan.json --output test-output/javascript
npm run generate:test-app -- --language python --plan examples/sample-approved-plan.json --output test-output/python
```

The sample plan in these commands can be replaced with the downloaded `approved-plan.json`. Open the generated folder in VS Code and follow its `README.md` to run it locally. Node.js is required for the JavaScript version and Python 3 for the Python version. `test-output/` is ignored by Git. During development, run `npm test` and `npm start` as needed; `npm run dist` is only for producing the portable Windows release artifact.

## Portable Windows app

This builds a portable x64 `.exe`; it does not install system-wide or require administrator access. The executable contains the Electron runtime and BYA app.

```bash
npm run dist
```

The output is `dist/BYA-0.1.0-portable.exe`.

## Pi integration spike

The portable app bundles Pi's coding-agent SDK and its MIT license text. The development browser preview uses Pi after plan approval, with OpenRouter PKCE, a free-model catalog filter, and no agent tools enabled. Credentials are held in memory only; no API credentials are bundled or written to disk. The packaged Electron app does not expose this generation workflow. A complete license inventory for all transitive dependencies is still needed before public consumer distribution.

## GitHub Actions build

The **Build Windows app** workflow runs on pushes, pull requests, or manual dispatch. It tests and builds the app on Windows, then uploads a `BYA-windows-portable` artifact. Download the executable from the workflow run's **Artifacts** section; artifacts are retained for 14 days.

## Landing page

The static informational site is in `site/`. Preview it locally with:

```bash
python3 -m http.server 8000 --directory site
```

The **Deploy BYA landing page** workflow publishes changes to `site/` through GitHub Pages. Enable **Settings → Pages → Build and deployment → Source: GitHub Actions** in the repository first. Once deployed, the site will be available at <https://sairamang.github.io/build_your_app/>.
