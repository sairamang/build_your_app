# BYA Development Handover

## Current state

BYA is an Electron prototype for gathering app requirements and creating an approved plain-language plan. A development browser preview now serves the same BYA planning UI in VS Code; it can optionally use Pi and OpenRouter to generate an app after approval.

The separate deterministic test scaffold supports JavaScript/Node.js and Python. It displays the approved plan's purpose, users, actions, and screens, with locally stored action checkboxes. **It is a test scaffold, not a complete or AI-generated implementation.** Pi-based app generation is available only in the development browser preview, not in the packaged Electron app.

## Preview BYA and generate an app with Pi

From the repository root:

1. Run `npm run start:browser`.
2. Open `http://127.0.0.1:4174` in VS Code's Simple Browser. In Codespaces, forward port 4174 in the Ports panel and use its forwarded URL.
3. Create and approve a plan, then choose **Connect OpenRouter**. Open the authorization link, approve the PKCE request, and paste the one-time authorization code back into BYA. The preview runs headlessly, so OpenRouter does not redirect back to the Codespace.
4. Choose a model with an explicit `:free` model ID and select **Generate app with Pi**. Routing aliases such as Auto Router are excluded. Generated source files are saved in a new subfolder under `test-output/generated-apps`; they are not executed.
5. Follow-up edits reopen the generated project's persisted Pi session. Session transcripts and their index are stored outside the served output at `~/.bya/pi-sessions` by default; `BYA_PI_SESSION_DIR` can override this location. Reconnect OpenRouter after server restarts because credentials remain memory-only.

To select a different output root, configure it when starting the server:

```bash
BYA_OUTPUT_DIR="$HOME/BYA-generated-apps" npm run start:browser
```

The OpenRouter key is kept in server memory only and is lost when the preview stops. It remains active in the OpenRouter account until revoked there. Free model availability and pricing can change; the preview refreshes the model catalog before generation and only allows text models with an explicit `:free` ID and zero catalog prices.

## Try the workflow

From the repository root in the VS Code integrated terminal:

1. Run `npm start`.
2. Create and approve a plan. The development-only **Download plan for test app** button saves `approved-plan.json` through the browser download flow. It is hidden in packaged builds.
3. Generate a JavaScript or Python scaffold into a new/empty output folder. Update the plan path if the file downloaded somewhere other than `~/Downloads`.

   ```bash
   npm run generate:test-app -- --language javascript --plan "$HOME/Downloads/approved-plan.json" --output test-output/from-approval-js
   ```

   ```bash
   npm run generate:test-app -- --language python --plan "$HOME/Downloads/approved-plan.json" --output test-output/from-approval-py
   ```

4. Open the generated folder in VS Code and follow its `README.md`. The JavaScript project runs with `npm start`; the Python project runs with `python3 app.py`. Both serve on `http://127.0.0.1:4173`. In Codespaces, forward/open port 4173 in VS Code's Ports panel. Run one project at a time unless changing the port.

For a quick test without completing the BYA flow, use `examples/sample-approved-plan.json` as the `--plan` argument.

## Recent implementation

- Added `src/project-generator.js` and tests to validate plans, generate the two project variants, and refuse non-empty output folders.
- Added `scripts/generate-test-app.js` and the `npm run generate:test-app` command.
- Added a development-mode plan download button, using the existing approval state and language translations.
- Added `npm run start:browser` for the actual BYA workflow in VS Code's browser, plus OpenRouter PKCE sign-in, free-model-only Pi app generation, and safe new-folder output.
- Pi response parsing also accepts a JSON code fence while still validating the exact generated-file schema.
- Pi generation progress and streamed response text are displayed in the browser preview; Pi tools remain disabled.
- Router aliases such as Auto Router are excluded from the free catalog; empty model responses get a specific message.
- Pi requests show elapsed wait time and remain active until the SDK completes or reports an error; there is no fixed model-response timeout.
- Pi progress event streams send periodic keep-alive comments to avoid idle browser/port-forwarding disconnects.
- `scripts/pi-model-check.js` runs a short text-only Pi prompt through the preview's in-memory OpenRouter connection without generating files.
- Generated project previews are served under the BYA preview origin; Stage 3 edit feedback streams to Pi and updates the selected project's `app.js`/`styles.css` without executing them.
- Generated apps retain their file-backed Pi conversation in the private session directory; legacy projects create a persistent session seeded by the first edit.
- Documented the workflow in `README.md`; added `test-output/` to `.gitignore`.
- No `.exe` was built during this iteration. Development uses `npm test`, `npm start`, or `npm run start:browser`; `npm run dist` remains the explicit Windows packaging command.

## Validation

- `npm test`: 34 tests passed, including persisted-session reopening across service instances.
- Generated JavaScript and Python servers both successfully served the sample plan.
- JavaScript syntax checks and Python compilation passed.
- The browser preview and its plan API were smoke-tested. A real OpenRouter sign-in/model request was not run because no user credentials were available.
- `npm start` needs a graphical display; the current Codespace is headless.

## Existing Pi packaging spike

The earlier spike added exact runtime dependency `@earendil-works/pi-coding-agent@1.8.0`, a `minimatch` override to `11.0.10`, an in-memory/no-tools SDK smoke test (`src/pi-runtime.test.js`), and the MIT text at `assets/PI-LICENSE.txt`. Its Windows portable build was previously produced at `dist/BYA-0.1.0-portable.exe` (117 MB; SHA-256 `2993c2928e6152bdb9f74b745f95d856bf7976d8f54e85657738fb457712491b`). This executable was not rebuilt as part of the test-scaffold work.

The Pi SDK's transitive license inventory still needs review before public consumer distribution. No credentials are bundled; browser-preview credentials remain in process memory only.

## Git/worktree notes

Changes are uncommitted and unpushed on `main`. The current work includes the test scaffold, browser workflow preview, Pi integration, and the earlier packaging spike. `BUILD_YOUR_APP.md` was already untracked before this work; do not stage it unintentionally. Generated `test-output/`, `dist/`, and `node_modules/` are ignored.
