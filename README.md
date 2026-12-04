# LiveFlow Studio

An unofficial fork of [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) (derived from upstream `v0.1.13`, commit `bc0f04da`) adding a real-time **Live Flow** multi-agent orchestration view to inspect active workflows, subagent hierarchies, swimlane timelines, tool calls, and skill usage from the right-hand panel.

> [!IMPORTANT]
> **Unofficial Fork & Trademark Notice**
>
> **LiveFlow Studio** is an independent, unofficial fork of the MIT-licensed [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) source tree and is **not affiliated with, endorsed by, sponsored by, or maintained by T3 Tools, Inc.**
>
> Per [TRADEMARK.md](./TRADEMARK.md), the MIT license grants rights **only to the source code** and does not grant rights to T3 Tools, Inc.'s trademarks, wordmarks, logos, or application icons (`T3 Code`, `T3 Connect`, `T3 Tools`). Unmodified upstream icon assets under `assets/` and internal upstream branding strings remain untouched from the `v0.1.13` baseline to keep the upstream diff minimal; replace those assets and branding strings before distributing any branded public binaries, installers, packages, or websites.

![LiveFlow Studio — Interactive multi-agent flow canvas](./docs/images/live-flow/flow-canvas.png)

---

## What's New in This Fork: Live Flow

Live Flow adds a dedicated right-panel workspace tab and toolbar button (`Live Flow`) to observe multi-agent orchestration runs as they execute:

- **Interactive Agent Flow Canvas** (`LiveFlowCanvas.tsx`):
  - Renders the orchestrator root and delegated subagent tree connected by rounded SVG trunk/branch connectors and state-colored directional markers.
  - Displays per-agent provider, model, and reasoning-effort metadata alongside live status pills (`Running`, `Waiting`, `Needs you`, `Done`, `Failed`).
  - Supports cursor-centered zoom and drag-panning with a compact control pill (`Fit`, `-`, `100%`, `+`) plus automatic multi-row worker grid wrapping.
- **Latest-Run Active vs. Inactive Tracking** (`liveFlowModel.ts`, `LiveFlowPanel.tsx`):
  - Tracks which subagents belong to the active turn/run (`Active in run`) versus earlier turns in the same thread (`Earlier run` / `Inactive`, rendered with muted cards and dashed connectors).
  - Includes a dedicated header `Hide inactive` / `Show inactive` toggle button (`EyeOff` / `Eye`) and splits active-run vs. historical model usage summaries.
- **Horizontal Timeline Swimlanes** (`LiveFlowTimeline.tsx`):
  - Visualizes orchestrator and worker execution windows along a shared time ruler with live elapsed counters and overlap inspection.
- **Slide-Over Agent Inspector & Tools Telemetry** (`LiveFlowPanel.tsx`, `LiveFlowToolsView.tsx`):
  - Clicking any agent card opens an inspector drawer showing prompt/result summaries, outbound delegation and inbound result transfers, detected skills (`Skills used`), and expandable tool/command/MCP/file/search call rows with category filters.
  - Provides one-click `Open Thread` navigation into any subagent or root thread.
- **Offline Demo Preview**:
  - Includes a 4-phase animated `Demo` toggle (`Orchestrator` delegating to parallel workers and progressing `Running` → `Done`) to explore the UI without active agent sessions.
- **Right-Panel Persistence & Localization**:
  - Persists open/closed Live Flow tabs alongside Files, Preview, Terminal, Diff, and Pull Requests (`rightPanelStore.ts`, `closedViewStore.ts`, `reopenClosedView.ts` consumers).
  - Localizes all 164 Live Flow UI strings across all 10 supported translation catalogs (`en`, `de`, `es`, `fr`, `ja`, `ko`, `pt-BR`, `ru`, `sv`, `zh`).

---

## Screenshots

### Slide-Over Agent Inspector & Expandable Tool/Skill Telemetry

Click any agent card to inspect its current run state, detected skills (`Skills used`), category-filtered tool calls, and expandable request/response previews without leaving the graph:

![LiveFlow Studio — Slide-over drawer with Tools and Skills telemetry](./docs/images/live-flow/inspector-tools.png)

### Latest-Run Active vs. Inactive Subagent Tracking

Distinguishes subagents running in the active prompt turn (`Active in run`) from completed workers in earlier turns (`Earlier run` / `Inactive`, rendered muted with dashed connectors and toggleable via `Hide inactive`):

![LiveFlow Studio — Active in run vs. Inactive earlier-run tracking](./docs/images/live-flow/active-inactive.png)

### Horizontal Timeline Swimlanes

Switch between **Flow** and **Timeline** to inspect parallel execution windows and per-agent elapsed durations at a glance:

![LiveFlow Studio — Horizontal timeline swimlanes](./docs/images/live-flow/timeline-swimlanes.png)

---

## Fork Changes Overview

| Area                    | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Purpose                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Live Flow core & views  | [`apps/web/src/components/liveFlow/`](./apps/web/src/components/liveFlow)                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Flow graph projection, canvas, swimlane timeline, tools/skills telemetry, inspector, unit/SSR/browser tests |
| Right panel integration | [`rightPanelStore.ts`](./apps/web/src/rightPanelStore.ts), [`closedViewStore.ts`](./apps/web/src/closedViewStore.ts), [`RightPanelTabs.tsx`](./apps/web/src/components/RightPanelTabs.tsx), [`PanelLayoutControls.tsx`](./apps/web/src/components/chat/PanelLayoutControls.tsx), [`RightPanelSurfaceContent.tsx`](./apps/web/src/components/chat/RightPanelSurfaceContent.tsx), [`useRightPanelActions.ts`](./apps/web/src/components/chat/useRightPanelActions.ts), [`ChatView.tsx`](./apps/web/src/components/ChatView.tsx) | First-class `"live-flow"` surface kind, toolbar toggle, tab lifecycle, keyboard/restore handling            |
| Theme tokens            | [`apps/web/src/index.css`](./apps/web/src/index.css)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `--live-flow-inactive-bg` and `--live-flow-inactive-fg` semantic styling tokens                             |
| Localization            | [`apps/web/src/i18n/translations/*.json`](./apps/web/src/i18n/translations)                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 164 Live Flow translation entries added across all 10 locales                                               |

---

## Development & Verification

### Prerequisites

- **Node.js** `26.x` (see `engines.node` in [`package.json`](./package.json))
- **pnpm** `12.x` (`pnpm@12.14.0` via Corepack) and **Vite+** (`vp` in `node_modules/.bin/`)

### Common Commands

```bash
# Install workspace dependencies
vp install

# Start local development server + web UI
vp dev

# Run formatting, lint, unused-code, and i18n checks
vp fmt --check
vp lint --report-unused-disable-directives
vp run knip:check
vp run i18n:check

# Build desktop + CLI server bundles (apps/desktop & apps/server)
vp run build:desktop
```

### Web & Live Flow Test Commands

From `apps/web`:

```bash
# Typecheck web app routes & React code
../../node_modules/.bin/effect-tsgo tsrs --noEmit

# Unit, SSR, and React Compiler coverage tests
../../node_modules/.bin/vp test run \
  src/closedViewStore.test.ts \
  src/reopenClosedView.test.ts \
  src/rightPanelStore.test.ts \
  src/components/RightPanelTabs.test.tsx \
  src/components/ChatView.logic.test.ts \
  src/components/liveFlow/liveFlowModel.test.ts \
  src/components/liveFlow/LiveFlowPanel.test.tsx \
  src/reactCompilerCoverage.test.ts

# Playwright headless Chromium browser tests
../../node_modules/.bin/vp test run --project browser \
  src/components/RightPanelTabs.browser.test.tsx \
  src/components/RightPanelSheet.browser.test.tsx \
  src/hooks/useRightPanelSurfaceClose.browser.test.tsx \
  src/components/liveFlow/LiveFlowPanel.browser.test.tsx
```

---

## Syncing with Upstream Updates

This repository is structured as a GitHub fork with two branches so upstream updates remain easy to pull in:

- `live-flow` (default branch): carries the Live Flow feature commits on top of upstream [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code).
- `main`: tracks upstream `pingdotgg/t3code/main`.

To update your local clone when upstream ships new commits:

```bash
# 1. Sync your fork's main branch with GitHub's "Sync fork" button or locally:
git fetch upstream
git checkout main
git merge --ff-only upstream/main

# 2. Bring upstream changes into live-flow and rebuild:
git checkout live-flow
git merge upstream/main   # or: git rebase upstream/main
vp install
vp run build:desktop
```

---

## Upstream Attribution & License

- **Upstream project:** [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code)
- **Base upstream revision:** `v0.1.13` (`bc0f04da`)
- **Upstream docs:** [Architecture overview](./docs/internals/01_architecture.md), [Development runbook](./docs/operations/00_development.md)
- **License:** MIT License — see [LICENSE](./LICENSE)
- **Trademark policy:** See [TRADEMARK.md](./TRADEMARK.md)
