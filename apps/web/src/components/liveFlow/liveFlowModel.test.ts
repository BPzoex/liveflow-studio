import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  ContextTransferId,
  EnvironmentId,
  EventId,
  MessageId,
  NodeId,
  OrchestrationV2ContextTransfer,
  OrchestrationV2Subagent,
  OrchestrationV2ThreadProjection,
  OrchestrationV2ThreadShell,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  buildDemoLiveFlowGraph,
  buildLiveFlowGraph,
  deriveThreadFlowStatus,
  extractSkillNameFromPath,
  filterActiveRunRoots,
  formatEffortLabel,
  formatProviderName,
  formatShortModelName,
  resolveTargetFlowThreadRefs,
} from "./liveFlowModel";

const envId = EnvironmentId.make("env-1");
const projectA = ProjectId.make("proj-a");
const projectB = ProjectId.make("proj-b");

function makeShell(overrides: {
  id: string;
  title: string;
  projectId?: ProjectId;
  providerInstanceId?: string;
  model?: string;
  status?: OrchestrationV2ThreadShell["status"];
  parentThreadId?: ThreadId | null;
  relationshipToParent?: "fork" | "subagent" | null;
  blockedOnThreadWait?: boolean;
  pendingRuntimeRequest?: OrchestrationV2ThreadShell["pendingRuntimeRequest"];
  pendingBackgroundTasks?: OrchestrationV2ThreadShell["pendingBackgroundTasks"];
  startedAt?: string;
  completedAt?: string;
  updatedAt?: string;
  latestUserAuthoredMessageAt?: string | null;
  archivedAt?: string | null;
  delegatedFrom?: OrchestrationV2ThreadShell["delegatedFrom"];
}): EnvironmentThreadShell {
  const threadId = ThreadId.make(overrides.id);
  const now = DateTime.makeUnsafe(overrides.updatedAt ?? "2026-12-02T12:00:00.000Z");
  const raw = {
    creationSource: "user",
    createdBy: { kind: "user", label: "User" },
    id: threadId,
    projectId: overrides.projectId ?? projectA,
    title: overrides.title,
    providerInstanceId: ProviderInstanceId.make(overrides.providerInstanceId ?? "codex"),
    modelSelection: {
      instanceId: ProviderInstanceId.make(overrides.providerInstanceId ?? "codex"),
      model: overrides.model ?? "gpt-5.4",
    },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: "main",
    worktreePath: null,
    lineage: {
      parentThreadId: overrides.parentThreadId ?? null,
      relationshipToParent: overrides.relationshipToParent ?? null,
      rootThreadId: overrides.parentThreadId ?? threadId,
    },
    forkedFrom: null,
    ...(overrides.delegatedFrom ? { delegatedFrom: overrides.delegatedFrom } : {}),
    latestRunId: RunId.make(`run-${overrides.id}`),
    latestRunStartedAt: overrides.startedAt ? DateTime.makeUnsafe(overrides.startedAt) : null,
    latestRunCompletedAt: overrides.completedAt ? DateTime.makeUnsafe(overrides.completedAt) : null,
    activeRunId:
      overrides.status &&
      overrides.status !== "idle" &&
      overrides.status !== "completed" &&
      overrides.status !== "failed"
        ? RunId.make(`run-${overrides.id}`)
        : null,
    status: overrides.status ?? "completed",
    blockedOnThreadWait: overrides.blockedOnThreadWait ?? false,
    pendingRuntimeRequest: overrides.pendingRuntimeRequest ?? null,
    pendingBackgroundTasks: overrides.pendingBackgroundTasks ?? [],
    latestVisibleMessage: null,
    latestUserMessageAt: now,
    ...(overrides.latestUserAuthoredMessageAt !== undefined
      ? {
          latestUserAuthoredMessageAt:
            overrides.latestUserAuthoredMessageAt === null
              ? null
              : DateTime.makeUnsafe(overrides.latestUserAuthoredMessageAt),
        }
      : {}),
    hasActionableProposedPlan: false,
    itemCount: 2,
    visibleItemCount: 2,
    createdAt: DateTime.makeUnsafe("2026-12-02T11:55:00.000Z"),
    updatedAt: now,
    archivedAt: overrides.archivedAt ? DateTime.makeUnsafe(overrides.archivedAt) : null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
  } as unknown as OrchestrationV2ThreadShell;

  return presentThreadShell(envId, raw);
}

describe("liveFlowModel", () => {
  it("formats provider and internal model names cleanly without clutter", () => {
    expect(formatProviderName("antigravity-acp")).toBe("Antigravity");
    expect(formatProviderName("codex-default", "codex")).toBe("Codex");
    expect(formatShortModelName("openai/gpt-5.4")).toBe("GPT-5.4");
    expect(formatShortModelName("gpt-6.2-sol")).toBe("GPT-6.2 Sol");
    expect(formatShortModelName("anthropic/claude-sonnet-4-6-20250514")).toBe("Claude Sonnet 4.6");
    expect(formatShortModelName("google/gemini-2.5-pro-preview")).toBe("Gemini 2.5 Pro");
    expect(formatShortModelName("gemini-pro-orchestrator-neon")).toBe("Neon");
    expect(formatShortModelName("gemini-4-hydrogen")).toBe("Gemini 4");
    expect(formatEffortLabel([{ id: "reasoningEffort", value: "high" }])).toBe("High");
    expect(formatEffortLabel([{ id: "reasoningEffort", value: "xhigh" }])).toBe("Extra high");
    expect(formatEffortLabel([{ id: "reasoningEffort", value: "max" }])).toBe("Max");
    expect(formatEffortLabel([{ id: "thought_level", value: "ultra" }])).toBe("Ultra");
    expect(formatEffortLabel([{ id: "thinking_level", value: "high" }])).toBe("High");
    expect(formatEffortLabel({ thinkingEffort: "xhigh" })).toBe("Extra high");
  });

  it("derives waiting, working, needs_you, failed, and done statuses", () => {
    const waitingShell = makeShell({
      id: "t-wait",
      title: "Waiting root",
      status: "running",
      blockedOnThreadWait: true,
    });
    const workingShell = makeShell({
      id: "t-work",
      title: "Working worker",
      status: "running",
    });
    const needsYouShell = makeShell({
      id: "t-ask",
      title: "Approval needed",
      status: "waiting",
      pendingRuntimeRequest: {
        id: "req-1" as never,
        kind: "approval",
        createdAt: DateTime.makeUnsafe("2026-12-02T12:00:00.000Z"),
      } as never,
    });
    const failedShell = makeShell({
      id: "t-fail",
      title: "Broken task",
      status: "failed",
    });
    const doneShell = makeShell({
      id: "t-done",
      title: "Clean task",
      status: "completed",
    });

    expect(deriveThreadFlowStatus(waitingShell)).toBe("waiting");
    expect(deriveThreadFlowStatus(workingShell)).toBe("working");
    expect(deriveThreadFlowStatus(needsYouShell)).toBe("needs_you");
    expect(deriveThreadFlowStatus(failedShell)).toBe("failed");
    expect(deriveThreadFlowStatus(doneShell)).toBe("done");
  });

  it("focuses on one live workflow instead of dumping historical threads, and summarizes active models", () => {
    const activeRoot = makeShell({
      id: "live-root",
      title: "Live Flow Orchestrator",
      providerInstanceId: "antigravity",
      model: "gemini-pro-orchestrator-neon",
      status: "running",
      blockedOnThreadWait: true,
      updatedAt: "2026-12-02T12:08:00.000Z",
    });
    const activeWorker = makeShell({
      id: "live-worker",
      title: "Build health-check script",
      parentThreadId: ThreadId.make("live-root"),
      relationshipToParent: "subagent",
      providerInstanceId: "codex",
      model: "gpt-6.2-sol",
      status: "running",
      updatedAt: "2026-12-02T12:08:30.000Z",
    });
    const historical1 = makeShell({
      id: "hist-1",
      title: "Old thread 1",
      status: "completed",
      updatedAt: "2026-12-02T11:00:00.000Z",
    });
    const historical2 = makeShell({
      id: "hist-2",
      title: "Old thread 2",
      status: "completed",
      updatedAt: "2026-12-02T10:00:00.000Z",
    });
    const otherRepoRunning = makeShell({
      id: "other-running",
      title: "Other repo live run",
      projectId: projectB,
      status: "running",
      updatedAt: "2026-12-02T12:07:00.000Z",
    });

    const graph = buildLiveFlowGraph({
      threads: [activeRoot, activeWorker, historical1, historical2, otherRepoRunning],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("live-root")),
      nowMs: Date.parse("2026-12-02T12:09:00.000Z"),
    });

    // All 3 workflows in projectA appear in the Flow selector, but only 1 focused flow renders on canvas.
    expect(graph.workflows).toHaveLength(3);
    expect(graph.visibleWorkflows).toHaveLength(1);
    expect(graph.roots).toHaveLength(1);
    expect(graph.roots[0]?.id).toBe("env-1:live-root");
    expect(graph.roots[0]?.currentAction?.text).toContain("Build health-check script");
    expect(graph.summary.workingAgents).toBe(1);
    expect(graph.summary.waitingAgents).toBe(1);
    expect(graph.summary.idleAgents).toBe(0);
    expect(graph.summary.activeModels).toEqual(["GPT-6.2 Sol"]);
    expect(graph.summary.flowModels).toEqual(["Neon", "GPT-6.2 Sol"]);
    expect(graph.summary.otherActiveCount).toBe(1);
  });

  it("extracts bidirectional delegation & result edges, real tool actions, and child projections", () => {
    const root = makeShell({
      id: "root-a",
      title: "Release Readiness Check",
      providerInstanceId: "antigravity",
      model: "gemini-pro-orchestrator-neon",
      status: "completed",
    });

    const now = DateTime.makeUnsafe("2026-12-02T12:01:00.000Z");
    const childThreadId = ThreadId.make("child-thread-1");
    const subagent: OrchestrationV2Subagent = {
      id: NodeId.make("sub-1"),
      threadId: ThreadId.make("root-a"),
      runId: RunId.make("run-root-a"),
      parentNodeId: NodeId.make("node-parent"),
      origin: "app_owned",
      createdBy: "agent",
      driver: ProviderDriverKind.make("codex"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      providerThreadId: null,
      childThreadId,
      nativeTaskRef: null,
      prompt: "Audit API uptime and implement 10-minute health monitor",
      title: "Implement 10-min API health monitor",
      model: "gpt-6.2-sol",
      status: "completed",
      result: "Implemented health monitor with passing tests",
      startedAt: DateTime.makeUnsafe("2026-12-02T12:00:10.000Z"),
      completedAt: now,
      updatedAt: now,
    };

    const spawnTransfer = {
      id: ContextTransferId.make("ct-spawn"),
      type: "subagent_spawn",
      sourceThreadId: ThreadId.make("root-a"),
      targetThreadId: childThreadId,
      status: "consumed",
      createdAt: DateTime.makeUnsafe("2026-12-02T12:00:10.000Z"),
      updatedAt: DateTime.makeUnsafe("2026-12-02T12:00:11.000Z"),
    } as unknown as OrchestrationV2ContextTransfer;

    const resultTransfer = {
      id: ContextTransferId.make("ct-result"),
      type: "subagent_result",
      sourceThreadId: childThreadId,
      targetThreadId: ThreadId.make("root-a"),
      status: "consumed",
      createdAt: DateTime.makeUnsafe("2026-12-02T12:00:59.000Z"),
      updatedAt: now,
    } as unknown as OrchestrationV2ContextTransfer;

    const rootProjection = {
      thread: {
        id: ThreadId.make("root-a"),
        projectId: projectA,
        title: "Release Readiness Check",
        branch: "main",
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("root-a"),
        },
      },
      providerTurns: [{ model: "gemini-pro-orchestrator-neon" }],
      subagents: [subagent],
      contextTransfers: [spawnTransfer, resultTransfer],
      visibleTurnItems: [],
    } as unknown as OrchestrationV2ThreadProjection;

    const childProjection = {
      thread: {
        id: childThreadId,
        projectId: projectA,
        title: "Implement 10-min API health monitor",
        branch: "feat/health-monitor",
        lineage: {
          parentThreadId: ThreadId.make("root-a"),
          relationshipToParent: "subagent",
          rootThreadId: ThreadId.make("root-a"),
        },
      },
      providerTurns: [{ model: "gpt-6.2-sol" }],
      subagents: [],
      contextTransfers: [],
      visibleTurnItems: [
        {
          position: 0,
          visibility: "local",
          sourceThreadId: childThreadId,
          sourceItemId: MessageId.make("m-cmd") as never,
          item: {
            id: EventId.make("ti-cmd") as never,
            threadId: childThreadId,
            runId: RunId.make("run-child"),
            nodeId: null,
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 0,
            status: "completed",
            title: "Run tests",
            startedAt: now,
            completedAt: now,
            updatedAt: now,
            type: "command_execution",
            input: 'powershell -NoProfile -Command "pnpm test health-check"',
          },
        },
      ],
    } as unknown as OrchestrationV2ThreadProjection;

    const refs = resolveTargetFlowThreadRefs({
      threads: [root],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("root-a")),
      selectedFlowId: "auto",
      primaryRootProjection: rootProjection,
    });
    expect(refs.primaryRootRef?.threadId).toBe("root-a");
    expect(refs.secondaryRefs.map((ref) => ref.threadId)).toEqual([childThreadId]);

    const projectionsByThreadKey = new Map<string, OrchestrationV2ThreadProjection>([
      ["env-1:root-a", rootProjection],
      [`env-1:${childThreadId}`, childProjection],
    ]);

    const graph = buildLiveFlowGraph({
      threads: [root],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("root-a")),
      projectionsByThreadKey,
      nowMs: Date.parse("2026-12-02T12:02:00.000Z"),
    });

    const builtRoot = graph.roots[0]!;
    expect(builtRoot.children).toHaveLength(1);
    const worker = builtRoot.children[0]!;
    expect(worker.agentBadgeLabel).toBe("Agent 01");
    expect(worker.modelLabel).toBe("GPT-6.2 Sol");
    expect(worker.branch).toBe("feat/health-monitor");
    expect(worker.recentSteps[0]?.label).toBe("Ran tests");
    expect(worker.recentSteps[0]?.detail).toContain("pnpm test health-check");

    // Both outbound delegation AND inbound result edge exist cleanly
    expect(graph.edges.some((edge) => edge.kind === "delegation")).toBe(true);
    expect(graph.edges.some((edge) => edge.kind === "result")).toBe(true);
    expect(builtRoot.communications).toHaveLength(2);
    expect(worker.communications).toHaveLength(2);
  });

  it("extracts real currentAction while working from visibleTurnItems", () => {
    const runningRoot = makeShell({
      id: "work-root",
      title: "Refactor panel",
      providerInstanceId: "codex",
      model: "gpt-6.2-sol",
      status: "running",
    });
    const now = DateTime.makeUnsafe("2026-12-02T12:05:00.000Z");
    const projection = {
      thread: {
        id: ThreadId.make("work-root"),
        projectId: projectA,
        title: "Refactor panel",
        branch: "main",
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("work-root"),
        },
      },
      providerTurns: [],
      subagents: [],
      contextTransfers: [],
      visibleTurnItems: [
        {
          position: 0,
          visibility: "local",
          sourceThreadId: ThreadId.make("work-root"),
          sourceItemId: MessageId.make("m-edit") as never,
          item: {
            id: EventId.make("ti-edit") as never,
            threadId: ThreadId.make("work-root"),
            runId: RunId.make("run-work-root"),
            nodeId: null,
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 0,
            status: "running",
            title: "Edit file",
            startedAt: now,
            completedAt: null,
            updatedAt: now,
            type: "file_change",
            fileName: "apps/web/src/components/liveFlow/LiveFlowCanvas.tsx",
          },
        },
      ],
    } as unknown as OrchestrationV2ThreadProjection;

    const graph = buildLiveFlowGraph({
      threads: [runningRoot],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("work-root")),
      activeProjection: projection,
      nowMs: Date.parse("2026-12-02T12:05:10.000Z"),
    });

    expect(graph.roots[0]?.currentAction).toEqual({
      text: "Editing LiveFlowCanvas.tsx",
      kind: "edit",
    });
  });

  it("auto-selects all-active when multiple workflows run and avoids double-counting otherActiveCount", () => {
    const activeA = makeShell({
      id: "act-a",
      title: "Active flow A",
      projectId: projectA,
      model: "gpt-6.2-sol",
      status: "running",
      updatedAt: "2026-12-02T12:08:00.000Z",
    });
    const activeB = makeShell({
      id: "act-b",
      title: "Active flow B",
      projectId: projectB,
      model: "gpt-6.2-astra",
      status: "running",
      updatedAt: "2026-12-02T12:09:00.000Z",
    });
    const idleOld = makeShell({
      id: "idle-old",
      title: "Completed old thread",
      projectId: projectA,
      status: "completed",
      updatedAt: "2026-12-02T10:00:00.000Z",
    });

    const allReposGraph = buildLiveFlowGraph({
      threads: [activeA, activeB, idleOld],
      selectedProjectId: null,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("act-a")),
      nowMs: Date.parse("2026-12-02T12:09:30.000Z"),
    });

    expect(allReposGraph.selectedFlowId).toBe("all-active");
    expect(allReposGraph.visibleWorkflows).toHaveLength(2);
    expect(allReposGraph.roots.map((r) => r.id)).toEqual(["env-1:act-a", "env-1:act-b"]);
    expect(allReposGraph.summary.workingAgents).toBe(2);
    expect(allReposGraph.summary.activeModels).toEqual(["GPT-6.2 Sol", "GPT-6.2 Astra"]);
    expect(allReposGraph.summary.otherActiveCount).toBe(0);
  });

  it("builds 4 mockup-aligned multi-agent demo states showcasing Running -> Done progression", () => {
    const t0 = buildDemoLiveFlowGraph(0, "Acme Workspace");
    const t1 = buildDemoLiveFlowGraph(1, "Acme Workspace");
    const t3 = buildDemoLiveFlowGraph(3, "Acme Workspace");

    expect(t0.totalCount).toBe(4);
    expect(t0.roots[0]?.modelLabel).toBe("Neon");
    expect(t0.roots[0]?.children.map((c) => c.agentBadgeLabel)).toEqual([
      "Agent 01",
      "Agent 02",
      "Agent 03",
    ]);
    expect(t0.roots[0]?.children.map((c) => c.status)).toEqual(["working", "working", "done"]);
    expect(t0.summary.workingAgents).toBe(3);
    expect(t0.summary.idleAgents).toBe(1);
    expect(t0.summary.activeModels).toEqual(["Neon", "GPT-6.2 Sol"]);

    // Phase 1: Agent 01 finishes while Agent 02 stays running and Orchestrator waits.
    expect(t1.edges.some((edge) => edge.kind === "result")).toBe(true);
    expect(t1.summary.workingAgents).toBe(1);
    expect(t1.summary.waitingAgents).toBe(1);
    expect(t1.summary.idleAgents).toBe(2);

    expect(t3.activeCount).toBe(0);
    expect(t3.summary.activeModels).toEqual([]);
    expect(t3.summary.flowModels).toEqual(["Neon", "GPT-6.2 Sol", "GPT-6.1 Terra"]);
    expect(t3.edges.filter((edge) => edge.kind === "result")).toHaveLength(3);
  });

  it("prioritizes active runtime over stale failed latestRun in deriveThreadFlowStatus", () => {
    const activeAfterFail = presentThreadShell(envId, {
      creationSource: "user",
      createdBy: { kind: "user", label: "User" },
      id: ThreadId.make("stale-fail"),
      projectId: projectA,
      title: "Recovered run",
      providerInstanceId: ProviderInstanceId.make("codex"),
      modelSelection: {
        instanceId: ProviderInstanceId.make("codex"),
        model: "gpt-6.2-sol",
      },
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: "main",
      worktreePath: null,
      lineage: {
        parentThreadId: null,
        relationshipToParent: null,
        rootThreadId: ThreadId.make("stale-fail"),
      },
      forkedFrom: null,
      latestRunId: RunId.make("run-old-failed"),
      activeRunId: RunId.make("run-new-active"),
      status: "running",
      blockedOnThreadWait: false,
      pendingRuntimeRequest: null,
      pendingBackgroundTasks: [],
      latestVisibleMessage: null,
      latestUserMessageAt: DateTime.makeUnsafe("2026-12-02T12:00:00.000Z"),
      hasActionableProposedPlan: false,
      itemCount: 1,
      visibleItemCount: 1,
      createdAt: DateTime.makeUnsafe("2026-12-02T11:50:00.000Z"),
      updatedAt: DateTime.makeUnsafe("2026-12-02T12:00:00.000Z"),
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      deletedAt: null,
    } as unknown as OrchestrationV2ThreadShell);

    const syntheticMixedState = {
      ...activeAfterFail,
      latestRun: {
        ...activeAfterFail.latestRun,
        status: "failed",
      },
    } as EnvironmentThreadShell;

    expect(deriveThreadFlowStatus(syntheticMixedState)).toBe("working");
  });

  it("scopes root telemetry away from subagent items, prefers active commands, cleans markdown/commands, and resolves active run effort", () => {
    const rootShell = makeShell({
      id: "telemetry-root",
      title: "Root orchestrator",
      providerInstanceId: "codex",
      model: "gpt-5.4",
      status: "running",
    });
    const t1 = DateTime.makeUnsafe("2026-12-02T12:01:00.000Z");
    const t2 = DateTime.makeUnsafe("2026-12-02T12:02:00.000Z");
    const childNodeId = NodeId.make("sub-node-1");

    const projection = {
      thread: {
        id: ThreadId.make("telemetry-root"),
        projectId: projectA,
        title: "Root orchestrator",
        branch: "main",
        goal: {
          objective: "## Objective\n- **Audit** [live flow](https://example.com) edges",
          status: "active",
        },
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("telemetry-root"),
        },
      },
      runs: [
        {
          id: RunId.make("run-completed"),
          status: "completed",
          activeAttemptId: "attempt-1",
          providerThreadId: "pt-1",
          modelSelection: {
            instanceId: ProviderInstanceId.make("codex"),
            model: "gpt-5.4",
            options: [{ id: "reasoningEffort", value: "low" }],
          },
        },
        {
          id: RunId.make("run-active"),
          status: "running",
          activeAttemptId: "attempt-2",
          providerThreadId: "pt-2",
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gpt-6.2-sol",
            options: { thinking_level: "high" },
          },
        },
      ],
      providerThreads: [],
      providerTurns: [
        {
          id: "turn-2",
          runAttemptId: "attempt-2",
          model: "gpt-6.2-sol",
        },
      ],
      subagents: [
        {
          id: childNodeId,
          threadId: ThreadId.make("telemetry-root"),
          runId: RunId.make("run-active"),
          parentNodeId: NodeId.make("root-node"),
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "- Inspect **subagent** telemetry",
          title: "Worker",
          model: null,
          status: "running",
          progress: undefined,
          result: null,
          startedAt: t1,
          completedAt: null,
          updatedAt: t2,
        } as unknown as OrchestrationV2Subagent,
      ],
      contextTransfers: [],
      visibleTurnItems: [
        {
          position: 0,
          visibility: "local",
          sourceThreadId: ThreadId.make("telemetry-root"),
          sourceItemId: MessageId.make("m-root-cmd") as never,
          item: {
            id: EventId.make("ti-root-cmd") as never,
            threadId: ThreadId.make("telemetry-root"),
            runId: RunId.make("run-active"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 0,
            status: "running",
            title: "Search",
            startedAt: t1,
            completedAt: null,
            updatedAt: t1,
            type: "command_execution",
            input: "$i=0; Get-Content -LiteralPath apps/web/src/App.tsx",
          },
        },
        {
          position: 1,
          visibility: "local",
          sourceThreadId: ThreadId.make("telemetry-root"),
          sourceItemId: MessageId.make("m-root-edit") as never,
          item: {
            id: EventId.make("ti-root-edit") as never,
            threadId: ThreadId.make("telemetry-root"),
            runId: RunId.make("run-active"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 1,
            status: "completed",
            title: "Edited file",
            startedAt: t2,
            completedAt: t2,
            updatedAt: t2,
            type: "file_change",
            fileName: "apps/web/src/Done.tsx",
          },
        },
        {
          position: 2,
          visibility: "local",
          sourceThreadId: ThreadId.make("telemetry-root"),
          sourceItemId: MessageId.make("m-child-noise") as never,
          item: {
            id: EventId.make("ti-child-noise") as never,
            threadId: ThreadId.make("telemetry-root"),
            runId: RunId.make("run-active"),
            nodeId: childNodeId,
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 2,
            status: "running",
            title: "Child approval",
            startedAt: t2,
            completedAt: null,
            updatedAt: t2,
            type: "approval_request",
            kind: "command",
            detail: "Should stay scoped to child only",
          },
        },
      ],
    } as unknown as OrchestrationV2ThreadProjection;

    const projectionsByThreadKey = new Map<string, OrchestrationV2ThreadProjection>([
      ["env-1:telemetry-root", projection],
    ]);

    const graph = buildLiveFlowGraph({
      threads: [rootShell],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("telemetry-root")),
      projectionsByThreadKey,
      nowMs: Date.parse("2026-12-02T12:03:00.000Z"),
    });

    const builtRoot = graph.roots[0]!;
    expect(builtRoot.modelLabel).toBe("GPT-6.2 Sol");
    expect(builtRoot.effortLabel).toBe("High");
    // Root prefers its active command_execution over completed edit and ignores child approval item
    expect(builtRoot.currentAction).toEqual({
      text: "Reading workspace files",
      kind: "run",
    });

    // Synthetic subagent with no childProjection does not borrow parent's model
    const subNode = builtRoot.children[0]!;
    expect(subNode.modelLabel).toBe("Default");
    expect(subNode.prompt).toBe("Inspect subagent telemetry");
    expect(subNode.currentAction?.kind).toBe("alert");
  });

  it("preserves remoteChild links, clears endedAtMs on resumed subagents, and folds nested parentNodeId + workflow agents", () => {
    const rootShell = makeShell({
      id: "fold-root",
      title: "Orchestrator",
      providerInstanceId: "antigravity",
      model: "gemini-pro-orchestrator-neon",
      status: "running",
      blockedOnThreadWait: true,
    });
    const resumedLinkedWorker = makeShell({
      id: "linked-worker",
      title: "Linked worker",
      parentThreadId: ThreadId.make("fold-root"),
      relationshipToParent: "subagent",
      model: "gpt-6.2-sol",
      status: "running",
      updatedAt: "2026-12-02T12:05:00.000Z",
    });

    const t1 = DateTime.makeUnsafe("2026-12-02T12:01:00.000Z");
    const t2 = DateTime.makeUnsafe("2026-12-02T12:04:00.000Z");
    const parentSubNodeId = NodeId.make("sub-outer");

    const projection = {
      thread: {
        id: ThreadId.make("fold-root"),
        projectId: projectA,
        title: "Orchestrator",
        branch: "main",
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("fold-root"),
        },
      },
      runs: [],
      providerThreads: [],
      providerTurns: [],
      subagents: [
        {
          id: parentSubNodeId,
          threadId: ThreadId.make("fold-root"),
          runId: RunId.make("run-fold-root"),
          parentNodeId: NodeId.make("root-node"),
          origin: "app_owned",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          remoteChild: {
            environmentId: EnvironmentId.make("remote-env"),
            threadId: ThreadId.make("remote-thread-1"),
            label: "Remote runner",
          },
          nativeTaskRef: null,
          prompt: "Execute remote workflow",
          title: "Outer runner",
          model: "gpt-6.2-sol",
          status: "running",
          result: null,
          startedAt: t1,
          completedAt: null,
          updatedAt: t2,
          workflow: {
            name: "audit",
            phases: [],
            agents: [
              {
                index: 0,
                agentId: "wf-agent-1",
                label: "Audit leaf",
                state: "running",
                model: "gpt-6.1-terra",
                effort: "max",
                startedAt: Date.parse("2026-12-02T12:04:00.000Z"),
                prompt: "**Check** security rules",
              },
            ],
          },
        } as unknown as OrchestrationV2Subagent,
        {
          id: NodeId.make("sub-inner"),
          threadId: ThreadId.make("fold-root"),
          runId: RunId.make("run-fold-root"),
          parentNodeId: parentSubNodeId,
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("claude"),
          providerInstanceId: ProviderInstanceId.make("claude"),
          providerThreadId: null,
          childThreadId: ThreadId.make("linked-worker"),
          nativeTaskRef: null,
          prompt: "Inner subtask",
          title: "Inner child",
          model: "claude-opus-5-5",
          status: "running",
          result: null,
          startedAt: t1,
          completedAt: t1,
          updatedAt: t2,
        } as unknown as OrchestrationV2Subagent,
      ],
      contextTransfers: [],
      visibleTurnItems: [],
    } as unknown as OrchestrationV2ThreadProjection;

    const graph = buildLiveFlowGraph({
      threads: [rootShell, resumedLinkedWorker],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("fold-root")),
      projectionsByThreadKey: new Map([["env-1:fold-root", projection]]),
      nowMs: Date.parse("2026-12-02T12:06:00.000Z"),
    });

    const outer = graph.roots[0]!.children[0]!;
    expect(outer.title).toBe("Outer runner");
    expect(outer.environmentId).toBe("remote-env");
    expect(outer.threadId).toBe("remote-thread-1");
    expect(outer.children.map((c) => c.title)).toEqual(["Linked worker", "Audit leaf"]);

    const resumedInner = outer.children[0]!;
    expect(resumedInner.endedAtMs).toBeNull();
    const wfLeaf = outer.children[1]!;
    expect(wfLeaf.modelLabel).toBe("GPT-6.1 Terra");
    expect(wfLeaf.effortLabel).toBe("Max");
  });

  it("detects active grandchildren and reserves sibling active roots in resolveTargetFlowThreadRefs", () => {
    const root1 = makeShell({
      id: "r1",
      title: "Root 1 (completed with active grandchild)",
      status: "completed",
      updatedAt: "2026-12-02T12:00:00.000Z",
    });
    const r1Child = makeShell({
      id: "r1-c",
      title: "Middle child",
      parentThreadId: ThreadId.make("r1"),
      relationshipToParent: "subagent",
      status: "completed",
      updatedAt: "2026-12-02T12:01:00.000Z",
    });
    const r1GrandChild = makeShell({
      id: "r1-gc",
      title: "Running grandchild",
      parentThreadId: ThreadId.make("r1-c"),
      relationshipToParent: "subagent",
      status: "running",
      updatedAt: "2026-12-02T12:08:00.000Z",
    });
    const extraChildren = Array.from({ length: 6 }, (_, index) =>
      makeShell({
        id: `r1-k-${index}`,
        title: `Extra child ${index}`,
        parentThreadId: ThreadId.make("r1"),
        relationshipToParent: "subagent",
        status: "running",
        updatedAt: `2026-12-02T12:02:0${index}.000Z`,
      }),
    );
    const root2 = makeShell({
      id: "r2",
      title: "Root 2 (active sibling)",
      status: "running",
      updatedAt: "2026-12-02T12:09:00.000Z",
    });

    const idleRoot = makeShell({
      id: "idle-r",
      title: "Idle recent thread",
      status: "completed",
      updatedAt: "2026-12-02T12:10:00.000Z",
    });

    // Even when auto-selected with an idle thread that has a newer updatedAt, r1's active grandchild activates r1
    const grandchildRefs = resolveTargetFlowThreadRefs({
      threads: [idleRoot, root1, r1Child, r1GrandChild],
      selectedProjectId: projectA,
      activeThreadRef: null,
      selectedFlowId: "auto",
      maxSecondaryRefs: 6,
    });
    expect(grandchildRefs.primaryRootRef?.threadId).toBe("r1");
    expect(grandchildRefs.secondaryRefs.map((ref) => ref.threadId)).toEqual(["r1-c", "r1-gc"]);

    // In all-active mode, sibling active root2 is reserved before r1's 6 extra children consume all slots
    const multiRootRefs = resolveTargetFlowThreadRefs({
      threads: [root1, r1Child, r1GrandChild, ...extraChildren, root2],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("r1")),
      selectedFlowId: "all-active",
      maxSecondaryRefs: 6,
    });
    expect(multiRootRefs.primaryRootRef?.threadId).toBe("r1");
    expect(multiRootRefs.secondaryRefs.map((ref) => ref.threadId)[0]).toBe("r2");
  });

  it("extracts tool calls, MCP server badges, and skills without false positives or cross-node bleed", () => {
    expect(extractSkillNameFromPath("C:\\repo\\.claude\\skills\\kit-implement\\SKILL.md")).toBe(
      "kit-implement",
    );
    expect(extractSkillNameFromPath("/tmp/docs/README.md")).toBeNull();

    const rootShell = makeShell({
      id: "tools-root",
      title: "Tools Orchestrator",
      providerInstanceId: "claude",
      model: "claude-opus-5-5",
      status: "running",
    });

    const tStart = DateTime.makeUnsafe("2026-12-02T12:00:00.000Z");
    const tMid = DateTime.makeUnsafe("2026-12-02T12:00:04.000Z");
    const tEnd = DateTime.makeUnsafe("2026-12-02T12:00:10.000Z");
    const subNodeId = NodeId.make("sub-tools-child");

    const projection = {
      thread: {
        id: ThreadId.make("tools-root"),
        projectId: projectA,
        title: "Tools Orchestrator",
        branch: "main",
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("tools-root"),
        },
      },
      runs: [],
      providerThreads: [],
      providerTurns: [],
      subagents: [
        {
          id: subNodeId,
          threadId: ThreadId.make("tools-root"),
          runId: RunId.make("run-tools-root"),
          parentNodeId: NodeId.make("root-node"),
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "Use $sub-only-skill to check module",
          title: "Child Worker",
          model: "gpt-6.2-sol",
          status: "running",
          progress: undefined,
          result: null,
          startedAt: tMid,
          completedAt: null,
          updatedAt: tEnd,
        } as unknown as OrchestrationV2Subagent,
      ],
      contextTransfers: [],
      visibleTurnItems: [
        {
          position: 0,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-user") as never,
          item: {
            id: EventId.make("ti-user") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 0,
            status: "completed",
            title: "User",
            startedAt: tStart,
            completedAt: tStart,
            updatedAt: tStart,
            type: "user_message",
            text: "Please check $env $pnpm $i and use $run-workflow carefully.",
            context: {
              version: 1,
              records: [
                {
                  contextId: "ctx-1",
                  kind: "skill",
                  label: "kit-design",
                  name: "kit-design",
                },
              ],
            },
            attachments: [],
          },
        },
        {
          position: 1,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-skill") as never,
          item: {
            id: EventId.make("ti-skill") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 1,
            status: "completed",
            title: "Skill",
            startedAt: tStart,
            completedAt: tMid,
            updatedAt: tMid,
            type: "dynamic_tool",
            toolName: "Skill",
            input: { skill: "kit-review" },
            output: "Skill instructions loaded.",
          },
        },
        {
          position: 2,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-read-skill") as never,
          item: {
            id: EventId.make("ti-read-skill") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 2,
            status: "completed",
            title: "Read file",
            startedAt: tStart,
            completedAt: tMid,
            updatedAt: tMid,
            type: "dynamic_tool",
            toolName: "read_file",
            input: { Path: "C:\\work\\skills\\kit-implement\\SKILL.md" },
            output: "# Kit Implement",
          },
        },
        {
          position: 3,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-t3-mcp") as never,
          item: {
            id: EventId.make("ti-t3-mcp") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 3,
            status: "completed",
            title: "T3 MCP",
            startedAt: tMid,
            completedAt: tEnd,
            updatedAt: tEnd,
            type: "dynamic_tool",
            toolName: "mcp_t3-code_delegate_task",
            input: { title: "Audit diff" },
            outputOmitted: true,
          },
        },
        {
          position: 4,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-ext-mcp") as never,
          item: {
            id: EventId.make("ti-ext-mcp") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 4,
            status: "completed",
            title: "GitHub MCP",
            startedAt: tMid,
            completedAt: tEnd,
            updatedAt: tEnd,
            type: "dynamic_tool",
            toolName: "mcp__github__list_issues",
            input: { state: "open" },
            output: [{ text: "Issue #12" }],
          },
        },
        {
          position: 5,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-shell-fail") as never,
          item: {
            id: EventId.make("ti-shell-fail") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 5,
            status: "failed",
            title: "Shell",
            startedAt: tMid,
            completedAt: tEnd,
            updatedAt: tEnd,
            type: "command_execution",
            input: "Get-Content -LiteralPath 'C:\\cfg\\antigravity-guide\\SKILL.md'",
            exitCode: 1,
            outputIndicatesFailure: true,
            output: "Permission denied",
          },
        },
        {
          position: 6,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-edit") as never,
          item: {
            id: EventId.make("ti-edit") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: NodeId.make("root-node"),
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 6,
            status: "completed",
            title: "File",
            startedAt: tMid,
            completedAt: tEnd,
            updatedAt: tEnd,
            type: "file_change",
            fileName: "src/app.ts",
            additions: 12,
            deletions: 3,
          },
        },
        {
          position: 7,
          visibility: "local",
          sourceThreadId: ThreadId.make("tools-root"),
          sourceItemId: MessageId.make("m-sub-skill") as never,
          item: {
            id: EventId.make("ti-sub-skill") as never,
            threadId: ThreadId.make("tools-root"),
            runId: RunId.make("run-tools-root"),
            nodeId: subNodeId,
            providerThreadId: null,
            providerTurnId: null,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: 7,
            status: "completed",
            title: "Child Skill",
            startedAt: tMid,
            completedAt: tEnd,
            updatedAt: tEnd,
            type: "dynamic_tool",
            toolName: "Skill",
            input: { skill: "child-secret-skill" },
            output: "Loaded for child",
          },
        },
      ],
    } as unknown as OrchestrationV2ThreadProjection;

    const graph = buildLiveFlowGraph({
      threads: [rootShell],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("tools-root")),
      projectionsByThreadKey: new Map([["env-1:tools-root", projection]]),
      nowMs: Date.parse("2026-12-02T12:01:00.000Z"),
    });

    const root = graph.roots[0]!;
    expect(root.toolCalls).toHaveLength(6);
    expect(root.usedSkills.map((s) => s.name)).toEqual([
      "kit-review",
      "antigravity-guide",
      "kit-implement",
      "kit-design",
      "run-workflow",
    ]);
    // Must not contain PowerShell vars or subagent's excluded skill
    expect(root.usedSkills.some((s) => s.name === "env" || s.name === "child-secret-skill")).toBe(
      false,
    );

    const t3Call = root.toolCalls.find((c) => c.toolName === "delegate_task")!;
    expect(t3Call.category).toBe("agent");
    expect(t3Call.badge).toBe("t3-code");
    expect(t3Call.durationMs).toBe(6000);
    expect(t3Call.outputPreview).toBe("Output available in thread");

    const githubCall = root.toolCalls.find((c) => c.toolName === "mcp__github__list_issues")!;
    expect(githubCall.category).toBe("mcp");
    expect(githubCall.badge).toBe("github");
    expect(githubCall.outputPreview).toBe("Issue #12");

    const shellCall = root.toolCalls.find((c) => c.toolName === "shell")!;
    expect(shellCall.status).toBe("failed");
    expect(shellCall.badge).toBe("exit 1");

    const editCall = root.toolCalls.find((c) => c.toolName === "file_change")!;
    expect(editCall.badge).toBe("+12 -3");

    // Excluded child receives its own Skill tool + prompt mention without leaking up
    const child = root.children[0]!;
    expect(child.toolCalls).toHaveLength(1);
    expect(child.usedSkills.map((s) => s.name)).toEqual(["child-secret-skill", "sub-only-skill"]);

    // Demo graph carries populated tool calls and skills for offline previewing
    const demo = buildDemoLiveFlowGraph(0, "Acme Workspace");
    expect(demo.roots[0]?.usedSkills[0]?.name).toBe("kit-design");
    expect(demo.roots[0]?.toolCalls).toHaveLength(3);
    expect(demo.roots[0]?.children[0]?.usedSkills[0]?.name).toBe("kit-implement");
  });

  it("tags earlier-turn agents as inactive when a later prompt uses fewer models, keeps live agents active, and filters cleanly", () => {
    const rootShell = makeShell({
      id: "multi-turn-root",
      title: "Multi-turn orchestrator",
      providerInstanceId: "antigravity",
      model: "gemini-pro-orchestrator-neon",
      status: "running",
      startedAt: "2026-12-02T12:10:00.000Z",
      updatedAt: "2026-12-02T12:11:00.000Z",
    });

    const t1Start = DateTime.makeUnsafe("2026-12-02T12:00:00.000Z");
    const t1Done = DateTime.makeUnsafe("2026-12-02T12:02:00.000Z");
    const t2Start = DateTime.makeUnsafe("2026-12-02T12:10:00.000Z");
    const t2Now = DateTime.makeUnsafe("2026-12-02T12:10:30.000Z");

    const projection = {
      thread: {
        id: ThreadId.make("multi-turn-root"),
        projectId: projectA,
        title: "Multi-turn orchestrator",
        branch: "main",
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("multi-turn-root"),
        },
      },
      runs: [
        {
          id: RunId.make("run-1"),
          ordinal: 1,
          userMessageId: MessageId.make("msg-1"),
          status: "completed",
          startedAt: t1Start,
          requestedAt: t1Start,
          completedAt: t1Done,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
        {
          id: RunId.make("run-2"),
          ordinal: 2,
          userMessageId: MessageId.make("msg-2"),
          status: "running",
          startedAt: t2Start,
          requestedAt: t2Start,
          completedAt: null,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
      ],
      messages: [
        {
          id: MessageId.make("msg-1"),
          role: "user",
          createdBy: "user",
          text: "First big prompt",
          createdAt: t1Start,
          updatedAt: t1Start,
        },
        {
          id: MessageId.make("msg-2"),
          role: "user",
          createdBy: "user",
          text: "Second smaller prompt",
          createdAt: t2Start,
          updatedAt: t2Start,
        },
      ],
      providerThreads: [],
      providerTurns: [],
      subagents: [
        {
          id: NodeId.make("sub-old-done"),
          threadId: ThreadId.make("multi-turn-root"),
          runId: RunId.make("run-1"),
          parentNodeId: NodeId.make("root-node"),
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "Old completed task",
          title: "Old done worker",
          model: "gpt-6.2-sol",
          status: "completed",
          result: "Finished earlier",
          startedAt: t1Start,
          completedAt: t1Done,
          updatedAt: t1Done,
        } as unknown as OrchestrationV2Subagent,
        {
          id: NodeId.make("sub-old-failed"),
          threadId: ThreadId.make("multi-turn-root"),
          runId: RunId.make("run-1"),
          parentNodeId: NodeId.make("root-node"),
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("claude"),
          providerInstanceId: ProviderInstanceId.make("claude"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "Old failed task",
          title: "Old failed worker",
          model: "claude-sonnet-4-6",
          status: "failed",
          result: "Earlier build failed",
          startedAt: t1Start,
          completedAt: t1Done,
          updatedAt: t1Done,
        } as unknown as OrchestrationV2Subagent,
        {
          id: NodeId.make("sub-old-still-running"),
          threadId: ThreadId.make("multi-turn-root"),
          runId: RunId.make("run-1"),
          parentNodeId: NodeId.make("root-node"),
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "Long running background task",
          title: "Background live worker",
          model: "gpt-6.1-terra",
          status: "running",
          result: null,
          startedAt: t1Start,
          completedAt: null,
          updatedAt: t2Now,
        } as unknown as OrchestrationV2Subagent,
        {
          id: NodeId.make("sub-new-active"),
          threadId: ThreadId.make("multi-turn-root"),
          runId: RunId.make("run-2"),
          parentNodeId: NodeId.make("root-node"),
          origin: "provider_native",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "New focused task",
          title: "Current run worker",
          model: "gpt-6.2-sol",
          status: "running",
          result: null,
          startedAt: t2Start,
          completedAt: null,
          updatedAt: t2Now,
        } as unknown as OrchestrationV2Subagent,
      ],
      contextTransfers: [],
      visibleTurnItems: [],
    } as unknown as OrchestrationV2ThreadProjection;

    const graph = buildLiveFlowGraph({
      threads: [rootShell],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("multi-turn-root")),
      projectionsByThreadKey: new Map([["env-1:multi-turn-root", projection]]),
      nowMs: Date.parse("2026-12-02T12:11:00.000Z"),
    });

    const root = graph.roots[0]!;
    expect(root.inLatestRun).toBe(true);
    // Active/latest-run children are ordered first, followed by inactive earlier-turn children
    expect(root.children.map((c) => [c.title, c.inLatestRun, c.agentBadgeLabel])).toEqual([
      ["Background live worker", true, "Agent 01"],
      ["Current run worker", true, "Agent 02"],
      ["Old done worker", false, "Agent 03"],
      ["Old failed worker", false, "Agent 04"],
    ]);

    // Earlier-run failures and completions do not inflate current-run failure/idle counts
    expect(graph.summary.inactiveAgents).toBe(2);
    expect(graph.summary.activeRunAgents).toBe(3);
    expect(graph.summary.workingAgents).toBe(3);
    expect(graph.summary.failedAgents).toBe(0);
    expect(graph.summary.idleAgents).toBe(0);
    expect(graph.summary.currentRunModels).toEqual(["Neon", "GPT-6.1 Terra", "GPT-6.2 Sol"]);
    expect(graph.summary.inactiveModels).toEqual(["Claude Sonnet 4.6"]);

    // Inactive failed node keeps its resultSummary for inspection, but clears live currentAction
    const oldFailed = root.children[3]!;
    expect(oldFailed.currentAction).toBeNull();
    expect(oldFailed.resultSummary).toBe("Earlier build failed");

    // Pruning inactive nodes leaves only the orchestrator and the 2 active-run children
    const pruned = filterActiveRunRoots(graph.roots);
    expect(pruned[0]?.children.map((c) => c.title)).toEqual([
      "Background live worker",
      "Current run worker",
    ]);
  });

  it("keeps async delegatedCompletion and continuation chains active, then marks them inactive on a solo follow-up prompt", () => {
    const t1 = DateTime.makeUnsafe("2026-12-02T12:00:00.000Z");
    const t2 = DateTime.makeUnsafe("2026-12-02T12:03:00.000Z");
    const t3 = DateTime.makeUnsafe("2026-12-02T12:05:00.000Z");
    const t4 = DateTime.makeUnsafe("2026-12-02T12:12:00.000Z");

    const rootShell = makeShell({
      id: "wake-root",
      title: "Async orchestrator",
      providerInstanceId: "antigravity",
      model: "gemini-pro-orchestrator-neon",
      status: "completed",
      updatedAt: "2026-12-02T12:06:00.000Z",
    });

    const baseProjection = {
      thread: {
        id: ThreadId.make("wake-root"),
        projectId: projectA,
        title: "Async orchestrator",
        branch: "main",
        lineage: {
          parentThreadId: null,
          relationshipToParent: null,
          rootThreadId: ThreadId.make("wake-root"),
        },
      },
      runs: [
        {
          id: RunId.make("run-1"),
          ordinal: 1,
          userMessageId: MessageId.make("msg-user-1"),
          status: "completed",
          startedAt: t1,
          requestedAt: t1,
          completedAt: t1,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
        {
          id: RunId.make("run-2"),
          ordinal: 2,
          userMessageId: MessageId.make("msg-wake-1"),
          status: "completed",
          startedAt: t2,
          requestedAt: t2,
          completedAt: t2,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
        {
          id: RunId.make("run-3"),
          ordinal: 3,
          userMessageId: MessageId.make("msg-continue"),
          restartContinuationOfRunId: RunId.make("run-2"),
          status: "completed",
          startedAt: t3,
          requestedAt: t3,
          completedAt: t3,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
        // A queued run that has not started yet must not replace the completed turn
        {
          id: RunId.make("run-queued"),
          ordinal: 4,
          userMessageId: MessageId.make("msg-queued"),
          status: "queued",
          startedAt: null,
          requestedAt: t3,
          completedAt: null,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
      ],
      messages: [
        {
          id: MessageId.make("msg-user-1"),
          role: "user",
          createdBy: "user",
          text: "Ship feature",
          createdAt: t1,
          updatedAt: t1,
        },
        {
          id: MessageId.make("msg-wake-1"),
          role: "user",
          createdBy: "system",
          text: "Delegated task finished",
          delegatedCompletion: {
            parentRunId: RunId.make("run-1"),
            generation: 1,
            taskIds: [NodeId.make("sub-a")],
          },
          createdAt: t2,
          updatedAt: t2,
        },
        {
          id: MessageId.make("msg-continue"),
          role: "user",
          createdBy: "system",
          text: "Restart continuation",
          createdAt: t3,
          updatedAt: t3,
        },
        {
          id: MessageId.make("msg-queued"),
          role: "user",
          createdBy: "user",
          text: "Queued prompt",
          createdAt: t3,
          updatedAt: t3,
        },
      ],
      providerThreads: [],
      providerTurns: [],
      subagents: [
        {
          id: NodeId.make("sub-a"),
          threadId: ThreadId.make("wake-root"),
          runId: RunId.make("run-1"),
          parentNodeId: NodeId.make("root-node"),
          origin: "app_owned",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "Worker A from initial run",
          title: "Worker A",
          model: "gpt-6.2-sol",
          status: "completed",
          result: "Done A",
          startedAt: t1,
          completedAt: t2,
          updatedAt: t2,
        } as unknown as OrchestrationV2Subagent,
        {
          id: NodeId.make("sub-b"),
          threadId: ThreadId.make("wake-root"),
          runId: RunId.make("run-2"),
          parentNodeId: NodeId.make("root-node"),
          origin: "app_owned",
          createdBy: { kind: "agent", label: "Agent" },
          driver: ProviderDriverKind.make("codex"),
          providerInstanceId: ProviderInstanceId.make("codex"),
          providerThreadId: null,
          childThreadId: null,
          nativeTaskRef: null,
          prompt: "Worker B from wake run",
          title: "Worker B",
          model: "gpt-6.1-terra",
          status: "completed",
          result: "Done B",
          startedAt: t2,
          completedAt: t3,
          updatedAt: t3,
        } as unknown as OrchestrationV2Subagent,
      ],
      contextTransfers: [],
      visibleTurnItems: [],
    } as unknown as OrchestrationV2ThreadProjection;

    const sameTurnGraph = buildLiveFlowGraph({
      threads: [rootShell],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("wake-root")),
      projectionsByThreadKey: new Map([["env-1:wake-root", baseProjection]]),
      nowMs: Date.parse("2026-12-02T12:06:00.000Z"),
    });

    expect(sameTurnGraph.summary.inactiveAgents).toBe(0);
    expect(sameTurnGraph.roots[0]?.children.every((child) => child.inLatestRun)).toBe(true);

    // Once a new user-authored prompt runs solo (0 subagents), both earlier workers become inactive
    const soloFollowUpProjection = {
      ...baseProjection,
      runs: [
        ...baseProjection.runs.slice(0, 3),
        {
          id: RunId.make("run-4"),
          ordinal: 4,
          userMessageId: MessageId.make("msg-user-2"),
          status: "completed",
          startedAt: t4,
          requestedAt: t4,
          completedAt: t4,
          modelSelection: {
            instanceId: ProviderInstanceId.make("antigravity"),
            model: "gemini-pro-orchestrator-neon",
          },
        },
      ],
      messages: [
        ...baseProjection.messages.slice(0, 3),
        {
          id: MessageId.make("msg-user-2"),
          role: "user",
          createdBy: "user",
          text: "Quick solo question",
          createdAt: t4,
          updatedAt: t4,
        },
      ],
    } as unknown as OrchestrationV2ThreadProjection;

    const soloGraph = buildLiveFlowGraph({
      threads: [rootShell],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("wake-root")),
      projectionsByThreadKey: new Map([["env-1:wake-root", soloFollowUpProjection]]),
      nowMs: Date.parse("2026-12-02T12:13:00.000Z"),
    });

    expect(soloGraph.summary.inactiveAgents).toBe(2);
    expect(soloGraph.summary.activeRunAgents).toBe(1);
    expect(soloGraph.summary.currentRunModels).toEqual(["Neon"]);
    expect(soloGraph.summary.inactiveModels).toEqual(["GPT-6.2 Sol", "GPT-6.1 Terra"]);
    expect(soloGraph.roots[0]?.children.every((child) => !child.inLatestRun)).toBe(true);
  });

  it("classifies inactive shell-only children using latestUserAuthoredMessageAt and detects re-activated child threads", () => {
    const rootShell = makeShell({
      id: "shell-root",
      title: "Shell-only orchestrator",
      providerInstanceId: "antigravity",
      model: "gemini-pro-orchestrator-neon",
      status: "completed",
      latestUserAuthoredMessageAt: "2026-12-02T12:10:00.000Z",
      startedAt: "2026-12-02T12:10:01.000Z",
      completedAt: "2026-12-02T12:11:00.000Z",
      updatedAt: "2026-12-02T12:11:00.000Z",
    });
    const oldChild = makeShell({
      id: "shell-old-child",
      title: "Earlier shell worker",
      parentThreadId: ThreadId.make("shell-root"),
      relationshipToParent: "subagent",
      model: "claude-sonnet-4-6",
      status: "completed",
      startedAt: "2026-12-02T12:00:05.000Z",
      completedAt: "2026-12-02T12:02:00.000Z",
      updatedAt: "2026-12-02T12:02:00.000Z",
    });
    const freshChild = makeShell({
      id: "shell-fresh-child",
      title: "Latest shell worker",
      parentThreadId: ThreadId.make("shell-root"),
      relationshipToParent: "subagent",
      model: "gpt-6.2-sol",
      status: "completed",
      startedAt: "2026-12-02T12:10:05.000Z",
      completedAt: "2026-12-02T12:10:50.000Z",
      updatedAt: "2026-12-02T12:10:50.000Z",
    });

    const shellGraph = buildLiveFlowGraph({
      threads: [rootShell, oldChild, freshChild],
      selectedProjectId: projectA,
      activeThreadRef: scopeThreadRef(envId, ThreadId.make("shell-root")),
      nowMs: Date.parse("2026-12-02T12:12:00.000Z"),
    });

    expect(shellGraph.roots[0]?.children.map((c) => [c.title, c.inLatestRun])).toEqual([
      ["Latest shell worker", true],
      ["Earlier shell worker", false],
    ]);
    expect(shellGraph.summary.inactiveAgents).toBe(1);
    expect(shellGraph.summary.currentRunModels).toEqual(["Neon", "GPT-6.2 Sol"]);
    expect(shellGraph.summary.inactiveModels).toEqual(["Claude Sonnet 4.6"]);
  });
});
