# Build Your App (BYA) — project context

## Product vision

BYA is a Windows desktop app for everyday people who have an idea for an app but do not know how to turn it into a clear plan. It is not a developer tool or a coding-agent interface.

The user explains what they need in their own words. BYA asks simple follow-up questions, creates an understandable plan, and lets the user review and approve it. After approval, our internal process uses our own prompts and tools to build the app. In the first release, BYA gathers requirements and produces the plan; it does not expose a developer workflow.

## User experience

- Install the Windows app, then open it from a desktop shortcut.
- Choose a language and describe the problem the app should solve.
- Answer short, plain-language follow-up questions.
- Review and revise a plan describing the app's purpose, users, actions, and possible screens.
- Approve the plan for our internal app-building process.

Do not expose harness choices, terminals, code, API keys, technical stack, or developer jargon. The user should not need to install or log in to a harness. Any harness is an internal planning engine only.

## Language and free access

- Support Indian languages as a core requirement, including languages beyond the 22 scheduled languages. Build localization to accommodate more languages, scripts, fonts, and mixed-language text; use native-speaker review before claiming a language is supported.
- Keep a free way to start. OpenCode's free models are a possible hidden planning-engine reference, not a user-facing choice. Do not promise fixed or unlimited free tokens; availability and limits can change. Never silently incur paid usage.

## Research so far

- **OpenCode** has an official desktop app and free models, but is developer-oriented. Treat it as a possible internal engine/reference, not the product we are building.
- **OpenChamber** bundles OpenCode in its desktop app.
- **TOKENICODE** guides users through installing and authenticating Claude Code.
- **Desktop CC GUI** supports multiple harnesses, but still requires per-harness setup.
- **Paradev** focuses on developer workflows such as parallel agents and code review.
- BYA's differentiator is guided, jargon-free requirements gathering for non-technical users, with Indian-language support and an internal build handoff.

## Step-by-step implementation plan

1. Define product rules, user-facing language, plan format, and success criteria.
2. Build the Windows desktop shell and installer; create a desktop shortcut.
3. Build the localization foundation and reviewed language support.
4. Implement guided, plain-language requirements gathering.
5. Add a hidden planning service that converts answers into a structured plan; keep its harness replaceable.
6. Build plan review, revision, approval, and saving.
7. Add privacy, reliability, accessibility, and Windows installation testing.
8. Pass approved plans into our internal app-building process, without exposing technical details to users.

**First milestone:** install BYA → choose language → describe an idea → review and approve a clear plan.