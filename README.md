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

## Portable Windows app

This builds a portable x64 `.exe`; it does not install system-wide or require administrator access. The executable contains the Electron runtime and BYA app.

```bash
npm run dist
```

The output is `dist/BYA-0.1.0-portable.exe`.

## GitHub Actions build

The **Build Windows app** workflow runs on pushes, pull requests, or manual dispatch. It tests and builds the app on Windows, then uploads a `BYA-windows-portable` artifact. Download the executable from the workflow run's **Artifacts** section; artifacts are retained for 14 days.

## Landing page

The static informational site is in `site/`. Preview it locally with:

```bash
python3 -m http.server 8000 --directory site
```

The **Deploy BYA landing page** workflow publishes changes to `site/` through GitHub Pages. Enable **Settings → Pages → Build and deployment → Source: GitHub Actions** in the repository first. Once deployed, the site will be available at <https://sairamang.github.io/build_your_app/>.
