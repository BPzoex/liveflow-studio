import "~/index.css";

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import {
  EnvironmentId,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ProviderInstanceId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { LiveFlowPanel } from "./LiveFlowPanel";

const envId = EnvironmentId.make("env-test");
const projectId = ProjectId.make("proj-1");
const rootThreadId = ThreadId.make("thread-root");
const childThreadId = ThreadId.make("thread-child");
const oldChildThreadId = ThreadId.make("thread-child-old");

const mockProjects: ReadonlyArray<EnvironmentProject> = [
  {
    environmentId: envId,
    id: projectId,
    title: "Acme Workspace",
    workspaceRoot: "/tmp/acme-workspace",
    defaultModelSelection: null,
    scripts: [],
  } as unknown as EnvironmentProject,
];

const now = DateTime.makeUnsafe("2026-12-02T12:00:00.000Z");

const baseThreadShells: ReadonlyArray<EnvironmentThreadShell> = [
  presentThreadShell(envId, {
    creationSource: "user",
    createdBy: { kind: "user", label: "User" },
    id: rootThreadId,
    projectId,
    title: "Release Readiness Check",
    providerInstanceId: ProviderInstanceId.make("antigravity"),
    modelSelection: {
      instanceId: ProviderInstanceId.make("antigravity"),
      model: "gemini-pro-orchestrator-neon",
    },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: "main",
    worktreePath: null,
    lineage: {
      parentThreadId: null,
      relationshipToParent: null,
      rootThreadId,
    },
    forkedFrom: null,
    latestRunId: RunId.make("run-root"),
    activeRunId: null,
    status: "completed",
    blockedOnThreadWait: false,
    pendingRuntimeRequest: null,
    pendingBackgroundTasks: [],
    latestVisibleMessage: null,
    latestUserMessageAt: now,
    hasActionableProposedPlan: false,
    itemCount: 2,
    visibleItemCount: 2,
    createdAt: DateTime.makeUnsafe("2026-12-02T11:55:00.000Z"),
    updatedAt: now,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
  } as unknown as OrchestrationV2ThreadShell),
  presentThreadShell(envId, {
    creationSource: "provider",
    createdBy: { kind: "agent", label: "Agent" },
    id: childThreadId,
    projectId,
    title: "API health monitor",
    providerInstanceId: ProviderInstanceId.make("codex"),
    modelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-6.2-sol",
      options: [{ id: "reasoningEffort", value: "high" }],
    },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: "feat/health-monitor",
    worktreePath: null,
    lineage: {
      parentThreadId: rootThreadId,
      relationshipToParent: "subagent",
      rootThreadId,
    },
    forkedFrom: null,
    latestRunId: RunId.make("run-child"),
    activeRunId: RunId.make("run-child"),
    status: "running",
    blockedOnThreadWait: false,
    pendingRuntimeRequest: null,
    pendingBackgroundTasks: [],
    latestVisibleMessage: null,
    latestUserMessageAt: now,
    hasActionableProposedPlan: false,
    itemCount: 1,
    visibleItemCount: 1,
    createdAt: DateTime.makeUnsafe("2026-12-02T11:56:00.000Z"),
    updatedAt: now,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
  } as unknown as OrchestrationV2ThreadShell),
];

let activeMockThreadShells: ReadonlyArray<EnvironmentThreadShell> = baseThreadShells;

vi.mock("~/state/entities", () => ({
  useProjects: () => mockProjects,
  useThreadShells: () => activeMockThreadShells,
  useThreadProjection: () => null,
}));

describe("LiveFlowPanel", () => {
  it("renders focused flow graph matching concept card hierarchy, controls, and drawer inspector", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    activeMockThreadShells = baseThreadShells;
    const host = document.createElement("div");
    host.className = "dark";
    host.style.cssText = "width: 960px; height: 680px; display: flex;";

    await using screen = await render(
      <LiveFlowPanel
        threadRef={scopeThreadRef(envId, rootThreadId)}
        projectId={projectId}
        visible={true}
      />,
      { container: host },
    );

    await expect.element(screen.getByText("Live Flow")).toBeVisible();
    await expect.element(screen.getByText("Acme Workspace")).toBeVisible();
    await expect.element(screen.getByText("1 running")).toBeVisible();
    await expect.element(screen.getByText("Neon")).toBeVisible();
    await expect.element(screen.getByText("Agent 01")).toBeVisible();
    await expect.element(screen.getByText("GPT-6.2 Sol · High")).toBeVisible();
    await expect.element(screen.getByText("API health monitor")).toBeVisible();

    const edgePaths = screen.container.querySelectorAll("[data-live-flow-canvas] svg path");
    expect(edgePaths.length).toBeGreaterThanOrEqual(1);

    // Zoom pill interactions
    await expect
      .element(screen.getByRole("button", { name: "Reset zoom" }))
      .toHaveTextContent("100%");
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await expect
      .element(screen.getByRole("button", { name: "Reset zoom" }))
      .toHaveTextContent("115%");
    await userEvent.click(screen.getByRole("button", { name: "Fit diagram" }));
    await expect
      .element(screen.getByRole("button", { name: "Reset zoom" }))
      .toHaveTextContent("100%");

    // Click card -> opens inspector drawer with native Open Thread button
    await userEvent.click(screen.getByText("API health monitor"));
    await expect.element(screen.getByRole("button", { name: "Open Thread" })).toBeVisible();

    // Escape closes slide-over drawer
    await userEvent.keyboard("{Escape}");
    expect(screen.container.querySelector("[data-live-flow-drawer]")).toBeNull();

    // Switch to Timeline view
    await userEvent.click(screen.getByRole("tab", { name: "Timeline" }));
    expect(screen.container.querySelector("[data-live-flow-timeline]")).not.toBeNull();

    // Switch back to Flow and toggle Demo mode
    await userEvent.click(screen.getByRole("tab", { name: "Flow" }));
    await userEvent.click(screen.getByRole("button", { name: "Demo" }));
    await expect.element(screen.getByText("Spec alignment review")).toBeVisible();
  });

  it("tags earlier-turn agents as Inactive, shows Active in run badges, and toggles inactive visibility", async () => {
    const turn2Start = DateTime.makeUnsafe("2026-12-02T12:10:00.000Z");
    const turn1Done = DateTime.makeUnsafe("2026-12-02T12:02:00.000Z");

    activeMockThreadShells = [
      presentThreadShell(envId, {
        creationSource: "user",
        createdBy: { kind: "user", label: "User" },
        id: rootThreadId,
        projectId,
        title: "Multi-turn thread",
        providerInstanceId: ProviderInstanceId.make("antigravity"),
        modelSelection: {
          instanceId: ProviderInstanceId.make("antigravity"),
          model: "gemini-pro-orchestrator-neon",
        },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: "main",
        worktreePath: null,
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId,
        },
        forkedFrom: null,
        latestRunId: RunId.make("run-root-2"),
        latestRunStartedAt: turn2Start,
        activeRunId: RunId.make("run-root-2"),
        status: "running",
        blockedOnThreadWait: false,
        pendingRuntimeRequest: null,
        pendingBackgroundTasks: [],
        latestVisibleMessage: null,
        latestUserMessageAt: turn2Start,
        latestUserAuthoredMessageAt: turn2Start,
        hasActionableProposedPlan: false,
        itemCount: 4,
        visibleItemCount: 4,
        createdAt: DateTime.makeUnsafe("2026-12-02T11:55:00.000Z"),
        updatedAt: turn2Start,
        archivedAt: null,
        settledOverride: null,
        settledAt: null,
        deletedAt: null,
      } as unknown as OrchestrationV2ThreadShell),
      presentThreadShell(envId, {
        creationSource: "provider",
        createdBy: { kind: "agent", label: "Agent" },
        id: childThreadId,
        projectId,
        title: "Latest prompt worker",
        providerInstanceId: ProviderInstanceId.make("codex"),
        modelSelection: {
          instanceId: ProviderInstanceId.make("codex"),
          model: "gpt-6.2-sol",
        },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: "feat/latest",
        worktreePath: null,
        lineage: {
          parentThreadId: rootThreadId,
          relationshipToParent: "subagent",
          rootThreadId,
        },
        forkedFrom: null,
        latestRunId: RunId.make("run-child-2"),
        latestRunStartedAt: turn2Start,
        activeRunId: RunId.make("run-child-2"),
        status: "running",
        blockedOnThreadWait: false,
        pendingRuntimeRequest: null,
        pendingBackgroundTasks: [],
        latestVisibleMessage: null,
        latestUserMessageAt: turn2Start,
        hasActionableProposedPlan: false,
        itemCount: 1,
        visibleItemCount: 1,
        createdAt: turn2Start,
        updatedAt: turn2Start,
        archivedAt: null,
        settledOverride: null,
        settledAt: null,
        deletedAt: null,
      } as unknown as OrchestrationV2ThreadShell),
      presentThreadShell(envId, {
        creationSource: "provider",
        createdBy: { kind: "agent", label: "Agent" },
        id: oldChildThreadId,
        projectId,
        title: "Earlier prompt worker",
        providerInstanceId: ProviderInstanceId.make("claude"),
        modelSelection: {
          instanceId: ProviderInstanceId.make("claude"),
          model: "claude-sonnet-4-6",
        },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: "feat/earlier",
        worktreePath: null,
        lineage: {
          parentThreadId: rootThreadId,
          relationshipToParent: "subagent",
          rootThreadId,
        },
        forkedFrom: null,
        latestRunId: RunId.make("run-child-old"),
        latestRunStartedAt: DateTime.makeUnsafe("2026-12-02T12:00:00.000Z"),
        latestRunCompletedAt: turn1Done,
        activeRunId: null,
        status: "completed",
        blockedOnThreadWait: false,
        pendingRuntimeRequest: null,
        pendingBackgroundTasks: [],
        latestVisibleMessage: null,
        latestUserMessageAt: turn1Done,
        hasActionableProposedPlan: false,
        itemCount: 1,
        visibleItemCount: 1,
        createdAt: DateTime.makeUnsafe("2026-12-02T12:00:00.000Z"),
        updatedAt: turn1Done,
        archivedAt: null,
        settledOverride: null,
        settledAt: null,
        deletedAt: null,
      } as unknown as OrchestrationV2ThreadShell),
    ];

    const host = document.createElement("div");
    host.className = "dark";
    host.style.cssText = "width: 960px; height: 680px; display: flex;";

    await using screen = await render(
      <LiveFlowPanel
        threadRef={scopeThreadRef(envId, rootThreadId)}
        projectId={projectId}
        visible={true}
      />,
      { container: host },
    );

    await expect.element(screen.getByText("Latest prompt worker")).toBeVisible();
    await expect.element(screen.getByText("Earlier prompt worker")).toBeVisible();
    await expect.element(screen.getByText("Active in run")).toBeVisible();
    await expect.element(screen.getByText("Earlier run")).toBeVisible();
    await expect.element(screen.getByText("Inactive")).toBeVisible();

    // Inspect the inactive agent -> shows explicit Not active in latest run banner
    await userEvent.click(screen.getByText("Earlier prompt worker"));
    await expect.element(screen.getByText("Not active in latest run")).toBeVisible();

    // Toggle header button to hide inactive agents -> hides card and closes stale inspector
    await userEvent.click(screen.getByRole("button", { name: "Hide inactive (1)" }));
    expect(screen.container.querySelector("[data-live-flow-inactive]")).toBeNull();
    expect(screen.container.querySelector("[data-live-flow-drawer]")).toBeNull();
    await expect.element(screen.getByRole("button", { name: "Show inactive (1)" })).toBeVisible();

    // Toggle back -> restores inactive card
    await userEvent.click(screen.getByRole("button", { name: "Show inactive (1)" }));
    await expect.element(screen.getByText("Earlier prompt worker")).toBeVisible();
  });
});
