import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { formatWorkingDurationLabel } from "@t3tools/client-runtime/state/models";
import type {
  OrchestrationV2ThreadProjection,
  ProjectId,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, Var, useGT, useMessages } from "gt-react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Box,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";

import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useProjects, useThreadProjection, useThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import {
  LiveFlowActionIcon,
  LiveFlowCanvas,
  LiveFlowRoleBadge,
  LiveFlowStatusPill,
} from "./LiveFlowCanvas";
import { LiveFlowTimeline } from "./LiveFlowTimeline";
import {
  formatToolCategoryLabel,
  type LiveFlowScopedToolCall,
  LiveFlowToolsView,
} from "./LiveFlowToolsView";
import {
  buildDemoLiveFlowGraph,
  buildLiveFlowGraph,
  filterActiveRunRoots,
  isFlowStatusActive,
  mergeSkillUsageLists,
  resolveTargetFlowThreadRefs,
  type LiveFlowActivityItem,
  type LiveFlowNode,
  type LiveFlowSkillUsage,
  type LiveFlowToolCategory,
} from "./liveFlowModel";

export interface LiveFlowPanelProps {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId | null;
  readonly visible: boolean;
}

type LiveFlowViewMode = "flow" | "timeline";
type DrawerMode = "closed" | "inspector" | "tools" | "activity";

const MAX_FLOW_TOOLS = 80;

function collectFlowToolsAndSkills(roots: ReadonlyArray<LiveFlowNode>): {
  readonly items: ReadonlyArray<LiveFlowScopedToolCall>;
  readonly skills: ReadonlyArray<LiveFlowSkillUsage>;
} {
  const items: LiveFlowScopedToolCall[] = [];
  const skillLists: Array<ReadonlyArray<LiveFlowSkillUsage>> = [];
  const walk = (node: LiveFlowNode) => {
    const agentLabel = node.agentBadgeLabel ? `${node.agentBadgeLabel}: ${node.title}` : node.title;
    for (const call of node.toolCalls) {
      items.push({ call, agentLabel });
    }
    if (node.usedSkills.length > 0) {
      skillLists.push(node.usedSkills);
    }
    for (const child of node.children) {
      walk(child);
    }
  };
  for (const root of roots) {
    walk(root);
  }
  items.sort((left, right) => right.call.timestampMs - left.call.timestampMs);
  return {
    items: items.slice(0, MAX_FLOW_TOOLS),
    skills: mergeSkillUsageLists(...skillLists),
  };
}

function formatShortTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function findNodeById(
  roots: ReadonlyArray<LiveFlowNode>,
  nodeId: string | null,
): LiveFlowNode | null {
  if (!nodeId) return null;
  for (const root of roots) {
    if (root.id === nodeId) return root;
    const found = findNodeById(root.children, nodeId);
    if (found) return found;
  }
  return null;
}

function findFirstNeedsYouNode(roots: ReadonlyArray<LiveFlowNode>): LiveFlowNode | null {
  for (const root of roots) {
    if (root.status === "needs_you") return root;
    const found = findFirstNeedsYouNode(root.children);
    if (found) return found;
  }
  return null;
}

function sameScopedRef(a: ScopedThreadRef | null, b: ScopedThreadRef | null): boolean {
  if (!a || !b) return false;
  return a.environmentId === b.environmentId && a.threadId === b.threadId;
}

export function LiveFlowPanel(props: LiveFlowPanelProps) {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();
  const projects = useProjects();
  const threadShells = useThreadShells(props.visible);

  const flowTabRef = useRef<HTMLButtonElement | null>(null);
  const timelineTabRef = useRef<HTMLButtonElement | null>(null);

  const [viewMode, setViewMode] = useState<LiveFlowViewMode>("flow");
  const [selectedRepoSelection, setSelectedRepoSelection] = useState<
    "thread-default" | "all" | ProjectId
  >("thread-default");
  const [selectedFlowSelection, setSelectedFlowSelection] = useState<
    "auto" | "all-active" | string
  >("auto");
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoTick, setDemoTick] = useState(0);
  const [hideInactive, setHideInactive] = useState(false);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("closed");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeThreadRef, setSelectedNodeThreadRef] = useState<ScopedThreadRef | null>(null);
  const [toolsCategoryFilter, setToolsCategoryFilter] = useState<LiveFlowToolCategory | "all">(
    "all",
  );
  const [overviewToolsExpanded, setOverviewToolsExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const effectiveProjectId: ProjectId | null =
    selectedRepoSelection === "all"
      ? null
      : selectedRepoSelection === "thread-default"
        ? props.projectId
        : selectedRepoSelection;

  const initialTargets = resolveTargetFlowThreadRefs({
    threads: threadShells,
    selectedProjectId: effectiveProjectId,
    activeThreadRef: props.threadRef,
    selectedFlowId: selectedFlowSelection,
  });

  const primaryRootRef =
    props.visible && !demoEnabled ? (initialTargets.primaryRootRef ?? props.threadRef) : null;
  const primaryRootEnvThread = useThreadProjection(primaryRootRef);

  const resolvedTargets = resolveTargetFlowThreadRefs({
    threads: threadShells,
    selectedProjectId: effectiveProjectId,
    activeThreadRef: props.threadRef,
    selectedFlowId: selectedFlowSelection,
    primaryRootProjection: primaryRootEnvThread?.projection ?? null,
    maxSecondaryRefs: 6,
  });

  const secRef0 = props.visible && !demoEnabled ? (resolvedTargets.secondaryRefs[0] ?? null) : null;
  const secRef1 = props.visible && !demoEnabled ? (resolvedTargets.secondaryRefs[1] ?? null) : null;
  const secRef2 = props.visible && !demoEnabled ? (resolvedTargets.secondaryRefs[2] ?? null) : null;
  const secRef3 = props.visible && !demoEnabled ? (resolvedTargets.secondaryRefs[3] ?? null) : null;
  const secRef4 = props.visible && !demoEnabled ? (resolvedTargets.secondaryRefs[4] ?? null) : null;
  const secRef5 = props.visible && !demoEnabled ? (resolvedTargets.secondaryRefs[5] ?? null) : null;

  const secEnvThread0 = useThreadProjection(secRef0);
  const secEnvThread1 = useThreadProjection(secRef1);
  const secEnvThread2 = useThreadProjection(secRef2);
  const secEnvThread3 = useThreadProjection(secRef3);
  const secEnvThread4 = useThreadProjection(secRef4);
  const secEnvThread5 = useThreadProjection(secRef5);

  const extraInspectedRef =
    props.visible &&
    !demoEnabled &&
    selectedNodeThreadRef !== null &&
    !sameScopedRef(selectedNodeThreadRef, primaryRootRef) &&
    !sameScopedRef(selectedNodeThreadRef, secRef0) &&
    !sameScopedRef(selectedNodeThreadRef, secRef1) &&
    !sameScopedRef(selectedNodeThreadRef, secRef2) &&
    !sameScopedRef(selectedNodeThreadRef, secRef3) &&
    !sameScopedRef(selectedNodeThreadRef, secRef4) &&
    !sameScopedRef(selectedNodeThreadRef, secRef5)
      ? selectedNodeThreadRef
      : null;
  const extraInspectedEnvThread = useThreadProjection(extraInspectedRef);

  const projectionsByThreadKey = new Map<string, OrchestrationV2ThreadProjection>();
  for (const [ref, envThread] of [
    [primaryRootRef, primaryRootEnvThread],
    [secRef0, secEnvThread0],
    [secRef1, secEnvThread1],
    [secRef2, secEnvThread2],
    [secRef3, secEnvThread3],
    [secRef4, secEnvThread4],
    [secRef5, secEnvThread5],
    [extraInspectedRef, extraInspectedEnvThread],
  ] as const) {
    if (ref && envThread?.projection) {
      projectionsByThreadKey.set(scopedThreadKey(ref), envThread.projection);
    }
  }

  const selectedProjectName = (() => {
    if (effectiveProjectId === null) return gt("All Repos");
    const match = projects.find(
      (project) =>
        project.id === effectiveProjectId &&
        project.environmentId === props.threadRef.environmentId,
    );
    return match?.isScratch ? gt("No project") : (match?.title ?? gt("Workspace"));
  })();

  const activeGraph = demoEnabled
    ? buildDemoLiveFlowGraph(demoTick, selectedProjectName, messages)
    : buildLiveFlowGraph({
        threads: threadShells,
        selectedProjectId: effectiveProjectId,
        activeThreadRef: props.threadRef,
        selectedFlowId: selectedFlowSelection,
        projectionsByThreadKey,
        nowMs,
        resolve: messages,
      });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the 2.4s demo phase cycle while Demo mode is enabled
  useEffect(() => {
    if (!props.visible || !demoEnabled) return;
    const timer = window.setInterval(() => {
      setDemoTick((prev) => (prev + 1) % 4);
      setNowMs(Date.now());
    }, 2400);
    return () => window.clearInterval(timer);
  }, [demoEnabled, props.visible]);

  const needsLiveDurationClock =
    props.visible &&
    !demoEnabled &&
    activeGraph.activeCount > 0 &&
    (drawerMode === "inspector" || viewMode === "timeline");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refreshes elapsed duration counters once per second only when Timeline or Inspector is visible
  useEffect(() => {
    if (!needsLiveDurationClock) return;
    const immediate = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [needsLiveDurationClock]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for window Escape key to dismiss the open slide-over drawer
  useEffect(() => {
    if (!props.visible || drawerMode === "closed") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDrawerMode("closed");
      setSelectedNodeId(null);
      setSelectedNodeThreadRef(null);
      setToolsCategoryFilter("all");
      setOverviewToolsExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerMode, props.visible]);

  const { summary } = activeGraph;
  const displayedRoots =
    !hideInactive || summary.inactiveAgents === 0
      ? activeGraph.roots
      : filterActiveRunRoots(activeGraph.roots);
  const inspectedNode = findNodeById(displayedRoots, selectedNodeId);
  const activeWorkflowCount = activeGraph.workflows.filter((workflow) => workflow.isActive).length;

  const selectedFlowDisplayLabel = (() => {
    if (activeGraph.selectedFlowId === "all-active") {
      return gt("All active ({count})", { count: activeWorkflowCount });
    }
    const current = activeGraph.workflows.find(
      (workflow) => workflow.id === activeGraph.selectedFlowId,
    );
    if (!current) return gt("No flow");
    return current.agentCount > 1 ? `${current.title} (${current.agentCount})` : current.title;
  })();

  const handleCloseDrawer = () => {
    setDrawerMode("closed");
    setSelectedNodeId(null);
    setSelectedNodeThreadRef(null);
    setToolsCategoryFilter("all");
    setOverviewToolsExpanded(false);
  };

  const handleSwitchViewMode = (nextMode: LiveFlowViewMode) => {
    setViewMode(nextMode);
  };

  const handleTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    mode: LiveFlowViewMode,
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextMode: LiveFlowViewMode = mode === "flow" ? "timeline" : "flow";
    handleSwitchViewMode(nextMode);
    if (nextMode === "flow") {
      flowTabRef.current?.focus();
    } else {
      timelineTabRef.current?.focus();
    }
  };

  const handleSelectRepo = (selection: "thread-default" | "all" | ProjectId) => {
    setDemoEnabled(false);
    setSelectedRepoSelection(selection);
    setSelectedFlowSelection("auto");
    setSelectedNodeId(null);
    setSelectedNodeThreadRef(null);
    setToolsCategoryFilter("all");
    setOverviewToolsExpanded(false);
  };

  const handleSelectFlow = (flowId: "auto" | "all-active" | string) => {
    setSelectedFlowSelection(flowId);
    setSelectedNodeId(null);
    setSelectedNodeThreadRef(null);
    setToolsCategoryFilter("all");
    setOverviewToolsExpanded(false);
  };

  const handleToggleDemo = () => {
    setDemoEnabled((prev) => {
      const next = !prev;
      if (next) setDemoTick(0);
      return next;
    });
    setSelectedNodeId(null);
    setSelectedNodeThreadRef(null);
    setToolsCategoryFilter("all");
    setOverviewToolsExpanded(false);
  };

  const handleToggleHideInactive = () => {
    setHideInactive((prev) => {
      const next = !prev;
      if (next && selectedNodeId) {
        const selected = findNodeById(activeGraph.roots, selectedNodeId);
        if (selected && !selected.inLatestRun) {
          setSelectedNodeId(null);
          setSelectedNodeThreadRef(null);
          if (drawerMode === "inspector") {
            setDrawerMode("closed");
          }
        }
      }
      return next;
    });
  };

  const handleSelectNode = (node: LiveFlowNode) => {
    setSelectedNodeId(node.id);
    setSelectedNodeThreadRef(
      node.environmentId && node.threadId
        ? scopeThreadRef(node.environmentId, node.threadId)
        : null,
    );
    setToolsCategoryFilter("all");
    setOverviewToolsExpanded(false);
    setDrawerMode((prev) => (prev === "tools" ? "tools" : "inspector"));
  };

  const handleJumpToPeer = (peerNodeId: string) => {
    const target = findNodeById(activeGraph.roots, peerNodeId);
    if (target) {
      if (!target.inLatestRun && hideInactive) {
        setHideInactive(false);
      }
      handleSelectNode(target);
    }
  };

  const handleOpenThread = (
    environmentId: ScopedThreadRef["environmentId"],
    threadId: ScopedThreadRef["threadId"],
  ) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
  };

  const handleActivityItemClick = (item: LiveFlowActivityItem) => {
    if (item.environmentId && item.threadId) {
      handleOpenThread(item.environmentId, item.threadId);
    }
  };

  const toggleActivityDrawer = () => {
    setDrawerMode((prev) => (prev === "activity" ? "closed" : "activity"));
  };

  const repoOptions = projects.filter(
    (project) => project.environmentId === props.threadRef.environmentId && !project.isScratch,
  );
  const flowMenuOptions = activeGraph.workflows.slice(0, 15);
  const runningOnlyCount = summary.workingAgents + summary.waitingAgents;
  const firstNeedsYouNode = findFirstNeedsYouNode(displayedRoots);
  const activeModelsCount = summary.activeModels.length;
  const activeModelsList = summary.activeModels.join(", ");
  const flowTelemetry = collectFlowToolsAndSkills(displayedRoots);
  const canvasKey = demoEnabled
    ? "demo"
    : `${effectiveProjectId ?? "all"}:${activeGraph.selectedFlowId ?? "none"}`;

  return (
    <div
      data-live-flow-panel
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-live-flow-canvas text-live-flow-text"
    >
      {/* Sleek single-row header matching the concept mockup */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-live-flow-border bg-live-flow-canvas px-4">
        {/* Left: Live Flow | Repo selector | Flow selector */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="shrink-0 text-sm font-semibold tracking-tight text-live-flow-text">
            <T>Live Flow</T>
          </span>

          <span className="h-4 w-px shrink-0 bg-live-flow-border" aria-hidden />

          <Menu>
            <MenuTrigger
              render={
                <button
                  type="button"
                  aria-label={gt("Filter by repository")}
                  className="inline-flex max-w-44 cursor-pointer items-center gap-2 rounded-lg border border-live-flow-border bg-live-flow-card px-3 py-1 text-xs font-medium text-live-flow-secondary transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
                />
              }
            >
              <span className="truncate">{selectedProjectName}</span>
              <ChevronDown className="size-3.5 shrink-0 opacity-65" />
            </MenuTrigger>
            <MenuPopup align="start">
              <MenuItem onClick={() => handleSelectRepo("all")}>
                <T>All Repos</T>
              </MenuItem>
              {repoOptions.map((project) => (
                <MenuItem key={project.id} onClick={() => handleSelectRepo(project.id)}>
                  {project.title}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>

          {!demoEnabled && activeGraph.workflows.length > 1 ? (
            <Menu>
              <MenuTrigger
                render={
                  <button
                    type="button"
                    aria-label={gt("Select workflow")}
                    className="inline-flex max-w-36 cursor-pointer items-center gap-1.5 rounded-lg border border-live-flow-border bg-live-flow-card px-2.5 py-1 text-xs text-live-flow-muted transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active sm:max-w-44"
                  />
                }
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    activeGraph.activeCount > 0
                      ? "bg-live-flow-working-fg motion-safe:animate-status-pulse"
                      : "bg-live-flow-done-fg/80",
                  )}
                />
                <span className="truncate">{selectedFlowDisplayLabel}</span>
                <ChevronDown className="size-3 shrink-0 opacity-65" />
              </MenuTrigger>
              <MenuPopup align="start">
                {activeWorkflowCount > 1 ? (
                  <MenuItem onClick={() => handleSelectFlow("all-active")}>
                    <T>
                      All active (<Var>{activeWorkflowCount}</Var>)
                    </T>
                  </MenuItem>
                ) : null}
                {flowMenuOptions.map((workflow) => (
                  <MenuItem key={workflow.id} onClick={() => handleSelectFlow(workflow.id)}>
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          workflow.hasAttention
                            ? "bg-live-flow-needs-fg"
                            : workflow.isActive
                              ? "bg-live-flow-working-fg"
                              : "bg-live-flow-muted/50",
                        )}
                      />
                      <span className="truncate">{workflow.title}</span>
                      {workflow.agentCount > 1 ? (
                        <span className="shrink-0 text-2xs text-live-flow-muted">
                          <T>
                            (<Var>{workflow.agentCount}</Var> agents)
                          </T>
                        </span>
                      ) : null}
                    </span>
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          ) : null}
        </div>

        {/* Center: Clean pill tabs (Flow | Timeline) */}
        <div
          role="tablist"
          aria-label={gt("Live Flow view mode")}
          className="inline-flex shrink-0 items-center rounded-full border border-live-flow-border bg-live-flow-pill p-0.5"
        >
          <button
            ref={flowTabRef}
            type="button"
            role="tab"
            tabIndex={viewMode === "flow" ? 0 : -1}
            aria-selected={viewMode === "flow"}
            onClick={() => handleSwitchViewMode("flow")}
            onKeyDown={(event) => handleTabKeyDown(event, "flow")}
            className={cn(
              "cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
              viewMode === "flow"
                ? "bg-live-flow-pill-active text-live-flow-text"
                : "text-live-flow-muted hover:text-live-flow-text",
            )}
          >
            <T>Flow</T>
          </button>
          <button
            ref={timelineTabRef}
            type="button"
            role="tab"
            tabIndex={viewMode === "timeline" ? 0 : -1}
            aria-selected={viewMode === "timeline"}
            onClick={() => handleSwitchViewMode("timeline")}
            onKeyDown={(event) => handleTabKeyDown(event, "timeline")}
            className={cn(
              "cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
              viewMode === "timeline"
                ? "bg-live-flow-pill-active text-live-flow-text"
                : "text-live-flow-muted hover:text-live-flow-text",
            )}
          >
            <T>Timeline</T>
          </button>
        </div>

        {/* Right: Needs you / Running / Live counter | Demo | Activity [count] */}
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          {summary.needsYouAgents > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (firstNeedsYouNode) handleSelectNode(firstNeedsYouNode);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-live-flow-needs-bg px-2.5 py-1 text-xs font-medium tabular-nums text-live-flow-needs-fg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-needs-fg"
            >
              <span
                className="size-1.5 rounded-full bg-current motion-safe:animate-status-pulse"
                aria-hidden
              />
              <T>
                <Var>{summary.needsYouAgents}</Var> needs you
              </T>
            </button>
          ) : null}

          {runningOnlyCount > 0 ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="hidden cursor-default items-center gap-1.5 rounded-full bg-live-flow-working-bg px-2.5 py-1 text-xs font-medium tabular-nums text-live-flow-working-fg md:inline-flex" />
                }
              >
                <span
                  className="size-1.5 rounded-full bg-current motion-safe:animate-status-pulse"
                  aria-hidden
                />
                <T>
                  <Var>{runningOnlyCount}</Var> running
                </T>
              </TooltipTrigger>
              {activeModelsCount > 0 ? (
                <TooltipPopup>
                  <T>
                    <Var>{activeModelsCount}</Var> active models: <Var>{activeModelsList}</Var>
                  </T>
                </TooltipPopup>
              ) : null}
            </Tooltip>
          ) : summary.needsYouAgents === 0 && !demoEnabled && summary.otherActiveCount > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSelectedRepoSelection("all");
                setSelectedFlowSelection("all-active");
              }}
              className="hidden cursor-pointer items-center gap-1.5 rounded-full bg-live-flow-working-bg px-2.5 py-1 text-xs font-medium tabular-nums text-live-flow-working-fg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active md:inline-flex"
            >
              <span
                className="size-1.5 rounded-full bg-current motion-safe:animate-status-pulse"
                aria-hidden
              />
              <T>
                <Var>{summary.otherActiveCount}</Var> live
              </T>
            </button>
          ) : null}

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-pressed={hideInactive}
                  onClick={handleToggleHideInactive}
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                    hideInactive
                      ? "border-live-flow-border-hover bg-live-flow-pill-active text-live-flow-text"
                      : "border-live-flow-border bg-live-flow-card text-live-flow-secondary hover:border-live-flow-border-hover hover:text-live-flow-text",
                  )}
                />
              }
            >
              {hideInactive ? (
                <Eye className="size-3.5 shrink-0" aria-hidden />
              ) : (
                <EyeOff className="size-3.5 shrink-0" aria-hidden />
              )}
              {hideInactive ? (
                summary.inactiveAgents > 0 ? (
                  <T>
                    Show inactive (<Var>{summary.inactiveAgents}</Var>)
                  </T>
                ) : (
                  <T>Inactive hidden</T>
                )
              ) : summary.inactiveAgents > 0 ? (
                <T>
                  Hide inactive (<Var>{summary.inactiveAgents}</Var>)
                </T>
              ) : (
                <T>Hide inactive</T>
              )}
            </TooltipTrigger>
            <TooltipPopup>
              {hideInactive ? (
                <T>Inactive agents from earlier runs are hidden. Click to show them.</T>
              ) : (
                <T>Hide inactive agents from earlier runs.</T>
              )}
            </TooltipPopup>
          </Tooltip>

          <button
            type="button"
            aria-pressed={demoEnabled}
            onClick={handleToggleDemo}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
              demoEnabled
                ? "bg-live-flow-done-bg text-live-flow-done-fg"
                : "text-live-flow-muted hover:bg-live-flow-pill hover:text-live-flow-text",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                demoEnabled ? "bg-live-flow-done-fg" : "bg-live-flow-muted/60",
              )}
              aria-hidden
            />
            <T>Demo</T>
          </button>

          <span className="h-4 w-px shrink-0 bg-live-flow-border" aria-hidden />

          <button
            type="button"
            aria-expanded={drawerMode !== "closed"}
            onClick={toggleActivityDrawer}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium text-live-flow-secondary transition-colors hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
          >
            <span>
              <T>Activity</T>
            </span>
            <span className="rounded-full bg-live-flow-pill px-2 py-0.5 text-2xs font-medium tabular-nums text-live-flow-secondary">
              {activeGraph.activities.length}
            </span>
          </button>
        </div>
      </header>

      {/* Full-bleed canvas or timeline */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {viewMode === "flow" ? (
          <LiveFlowCanvas
            key={canvasKey}
            roots={displayedRoots}
            selectedNodeId={selectedNodeId}
            demoEnabled={demoEnabled}
            rightInset={drawerMode !== "closed" ? 336 : 0}
            onSelectNode={handleSelectNode}
            onEnableDemo={handleToggleDemo}
            onBackgroundClick={handleCloseDrawer}
          />
        ) : (
          <LiveFlowTimeline
            roots={displayedRoots}
            selectedNodeId={selectedNodeId}
            nowMs={nowMs}
            onSelectNode={handleSelectNode}
            onEnableDemo={handleToggleDemo}
          />
        )}

        {/* Slide-over Activity / Agent Inspector drawer (closed by default) */}
        {drawerMode !== "closed" ? (
          <aside
            data-live-flow-drawer
            className="absolute top-0 right-0 bottom-0 z-20 flex w-84 max-w-4/5 flex-col border-l border-live-flow-border bg-live-flow-drawer/98 backdrop-blur-xs"
          >
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-live-flow-border px-3.5">
              <div className="flex items-center gap-1">
                {inspectedNode ? (
                  <button
                    type="button"
                    onClick={() => setDrawerMode("inspector")}
                    className={cn(
                      "cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                      drawerMode === "inspector"
                        ? "bg-live-flow-pill text-live-flow-text"
                        : "text-live-flow-muted hover:text-live-flow-text",
                    )}
                  >
                    <T>Agent</T>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setDrawerMode("tools")}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                    drawerMode === "tools"
                      ? "bg-live-flow-pill text-live-flow-text"
                      : "text-live-flow-muted hover:text-live-flow-text",
                  )}
                >
                  <T>
                    Tools (
                    <Var>
                      {inspectedNode ? inspectedNode.toolCalls.length : flowTelemetry.items.length}
                    </Var>
                    )
                  </T>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerMode("activity")}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                    drawerMode === "activity" || (!inspectedNode && drawerMode !== "tools")
                      ? "bg-live-flow-pill text-live-flow-text"
                      : "text-live-flow-muted hover:text-live-flow-text",
                  )}
                >
                  <T>
                    Activity (<Var>{activeGraph.activities.length}</Var>)
                  </T>
                </button>
              </div>
              <button
                type="button"
                aria-label={gt("Close drawer")}
                onClick={handleCloseDrawer}
                className="flex size-6 cursor-pointer items-center justify-center rounded-md text-live-flow-muted transition-colors hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
              {drawerMode === "tools" ? (
                <LiveFlowToolsView
                  key={inspectedNode?.id ?? "flow-all"}
                  items={
                    inspectedNode
                      ? inspectedNode.toolCalls.map((call) => ({ call }))
                      : flowTelemetry.items
                  }
                  skills={inspectedNode ? inspectedNode.usedSkills : flowTelemetry.skills}
                  scopeLabel={
                    inspectedNode
                      ? inspectedNode.agentBadgeLabel
                        ? `${inspectedNode.agentBadgeLabel}: ${inspectedNode.title}`
                        : inspectedNode.title
                      : null
                  }
                  categoryFilter={toolsCategoryFilter}
                  onCategoryFilterChange={setToolsCategoryFilter}
                />
              ) : drawerMode === "inspector" && inspectedNode ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-start gap-3">
                    <LiveFlowRoleBadge role={inspectedNode.role} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold leading-snug text-live-flow-text">
                        {inspectedNode.agentBadgeLabel
                          ? `${inspectedNode.agentBadgeLabel}: ${inspectedNode.title}`
                          : inspectedNode.title}
                      </div>
                      <div className="mt-0.5 text-xs text-live-flow-muted">
                        {inspectedNode.effortLabel ? (
                          <T>
                            <Var>{inspectedNode.providerLabel}</Var> ·{" "}
                            <Var>{inspectedNode.modelLabel}</Var> ·{" "}
                            <Var>{inspectedNode.effortLabel}</Var>
                          </T>
                        ) : (
                          <T>
                            <Var>{inspectedNode.providerLabel}</Var> ·{" "}
                            <Var>{inspectedNode.modelLabel}</Var>
                          </T>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <LiveFlowStatusPill
                        status={inspectedNode.status}
                        inactive={!inspectedNode.inLatestRun}
                      />
                      <span className="text-xs tabular-nums text-live-flow-subtle">
                        {formatWorkingDurationLabel(
                          Math.max(
                            1000,
                            (inspectedNode.endedAtMs ??
                              (isFlowStatusActive(inspectedNode.status)
                                ? Math.max(nowMs, inspectedNode.startedAtMs + 1000)
                                : inspectedNode.updatedAtMs)) - inspectedNode.startedAtMs,
                          ),
                          messages,
                        )}
                      </span>
                    </div>
                    {inspectedNode.threadId && inspectedNode.environmentId ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenThread(inspectedNode.environmentId!, inspectedNode.threadId!)
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-live-flow-border bg-live-flow-card px-2.5 py-1 text-xs font-medium text-live-flow-text transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
                      >
                        <T>Open Thread</T>
                        <ArrowUpRight className="size-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {!inspectedNode.inLatestRun ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-live-flow-border bg-live-flow-inactive-bg/70 px-2.5 py-1.5 text-2xs text-live-flow-inactive-fg">
                      <span>
                        <T>Not active in latest run</T>
                      </span>
                      <span className="shrink-0 font-medium">
                        {inspectedNode.status === "failed" ? (
                          <T>Earlier run · Failed</T>
                        ) : (
                          <T>Earlier run · Done</T>
                        )}
                      </span>
                    </div>
                  ) : summary.inactiveAgents > 0 ? (
                    <div className="flex items-center gap-1.5 rounded-lg bg-live-flow-pill px-2.5 py-1.5 text-2xs font-medium text-live-flow-secondary">
                      <span className="size-1.5 rounded-full bg-live-flow-working-fg" aria-hidden />
                      <T>Active in latest run</T>
                    </div>
                  ) : null}

                  {inspectedNode.currentAction ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Current Step</T>
                      </span>
                      <div className="flex items-center gap-2 rounded-lg bg-live-flow-pill px-2.5 py-1.5 text-xs text-live-flow-text">
                        <LiveFlowActionIcon
                          kind={inspectedNode.currentAction.kind}
                          className="size-3.5 shrink-0 text-live-flow-working-fg"
                        />
                        <span className="leading-relaxed">{inspectedNode.currentAction.text}</span>
                      </div>
                    </div>
                  ) : null}

                  {inspectedNode.branch ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Branch</T>
                      </span>
                      <code className="truncate rounded-md bg-live-flow-pill px-2 py-1 font-mono text-xs text-live-flow-secondary">
                        {inspectedNode.branch}
                      </code>
                    </div>
                  ) : null}

                  {inspectedNode.prompt ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Task</T>
                      </span>
                      <p className="text-xs leading-relaxed text-live-flow-secondary">
                        {inspectedNode.prompt}
                      </p>
                    </div>
                  ) : null}

                  {inspectedNode.resultSummary ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Result</T>
                      </span>
                      <p className="text-xs leading-relaxed text-live-flow-secondary">
                        {inspectedNode.resultSummary}
                      </p>
                    </div>
                  ) : null}

                  {inspectedNode.usedSkills.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Skills</T>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {inspectedNode.usedSkills.map((skill) => (
                          <button
                            key={skill.name}
                            type="button"
                            onClick={() => {
                              setToolsCategoryFilter("skill");
                              setDrawerMode("tools");
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-live-flow-border bg-live-flow-card/70 px-2 py-1 text-2xs font-medium text-live-flow-text transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
                          >
                            <Box
                              className="size-3 shrink-0 text-live-flow-working-fg"
                              aria-hidden
                            />
                            <span className="truncate">{skill.name}</span>
                            {skill.count > 1 ? (
                              <span className="tabular-nums text-live-flow-subtle">
                                <T>
                                  ×<Var>{skill.count}</Var>
                                </T>
                              </span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {inspectedNode.communications.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Communications</T>
                      </span>
                      <div className="flex flex-col gap-1.5">
                        {inspectedNode.communications.map((comm) => (
                          <button
                            key={comm.id}
                            type="button"
                            onClick={() => handleJumpToPeer(comm.peerNodeId)}
                            className="flex cursor-pointer flex-col gap-1 rounded-xl border border-live-flow-border bg-live-flow-card/70 px-2.5 py-2 text-left transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
                          >
                            <div className="flex items-center justify-between gap-2 text-2xs">
                              <span className="inline-flex min-w-0 items-center gap-1 font-medium text-live-flow-text">
                                {comm.direction === "outgoing" ? (
                                  <ArrowRight className="size-3 shrink-0 text-live-flow-working-fg" />
                                ) : (
                                  <ArrowLeft className="size-3 shrink-0 text-live-flow-done-fg" />
                                )}
                                <span className="truncate">{comm.peerTitle}</span>
                              </span>
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-1.5 py-0.5 text-3xs font-medium",
                                  comm.kind === "result"
                                    ? "bg-live-flow-done-bg text-live-flow-done-fg"
                                    : "bg-live-flow-pill text-live-flow-secondary",
                                )}
                              >
                                {comm.label}
                              </span>
                            </div>
                            {comm.detail ? (
                              <p className="line-clamp-2 text-2xs leading-snug text-live-flow-muted">
                                {comm.detail}
                              </p>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {inspectedNode.toolCalls.length > 0 ? (
                    (() => {
                      const categoryCounts = new Map<LiveFlowToolCategory, number>();
                      for (const call of inspectedNode.toolCalls) {
                        categoryCounts.set(
                          call.category,
                          (categoryCounts.get(call.category) ?? 0) + 1,
                        );
                      }
                      const topCategories = [...categoryCounts.entries()]
                        .sort((left, right) => right[1] - left[1])
                        .slice(0, 2);

                      return (
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            aria-expanded={overviewToolsExpanded}
                            onClick={() => setOverviewToolsExpanded((prev) => !prev)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-live-flow-border bg-live-flow-card/70 px-2.5 py-2 text-left text-xs transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium text-live-flow-text">
                              {overviewToolsExpanded ? (
                                <ChevronDown
                                  className="size-3.5 shrink-0 text-live-flow-subtle"
                                  aria-hidden
                                />
                              ) : (
                                <ChevronRight
                                  className="size-3.5 shrink-0 text-live-flow-subtle"
                                  aria-hidden
                                />
                              )}
                              <T>
                                Tool calls (<Var>{inspectedNode.toolCalls.length}</Var>)
                              </T>
                            </span>
                            <span className="truncate text-2xs tabular-nums text-live-flow-subtle">
                              {topCategories.map(([category, count], idx) => (
                                <span key={category}>
                                  {idx > 0 ? " · " : null}
                                  <T>
                                    <Var>{count}</Var>{" "}
                                    <Var>{formatToolCategoryLabel(category, gt)}</Var>
                                  </T>
                                </span>
                              ))}
                            </span>
                          </button>

                          {overviewToolsExpanded ? (
                            <div className="flex flex-col gap-1.5">
                              {inspectedNode.toolCalls.slice(0, 5).map((call) => (
                                <div
                                  key={call.id}
                                  className="flex items-center gap-2 rounded-lg border border-live-flow-border bg-live-flow-card/55 px-2.5 py-1.5 text-xs"
                                >
                                  <LiveFlowActionIcon
                                    kind={call.kind}
                                    className={cn(
                                      "size-3.5 shrink-0",
                                      call.status === "failed"
                                        ? "text-live-flow-failed-fg"
                                        : call.status === "running"
                                          ? "text-live-flow-working-fg"
                                          : "text-live-flow-muted",
                                    )}
                                  />
                                  <span className="min-w-0 flex-1 truncate font-medium text-live-flow-text">
                                    {call.label}
                                  </span>
                                  {call.badge ? (
                                    <span className="shrink-0 rounded-full bg-live-flow-pill px-1.5 py-0.5 text-3xs text-live-flow-secondary">
                                      {call.badge}
                                    </span>
                                  ) : null}
                                  <span className="shrink-0 text-3xs tabular-nums text-live-flow-subtle">
                                    {formatShortTime(call.timestampMs)}
                                  </span>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setToolsCategoryFilter("all");
                                  setDrawerMode("tools");
                                }}
                                className="cursor-pointer self-start rounded-md px-2 py-1 text-2xs font-medium text-live-flow-working-fg hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
                              >
                                <T>Inspect all in Tools</T>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })()
                  ) : inspectedNode.recentSteps.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
                        <T>Recent Steps</T>
                      </span>
                      <div className="flex flex-col gap-1.5">
                        {inspectedNode.recentSteps.map((step) => (
                          <div
                            key={step.id}
                            className="flex items-start gap-2 rounded-lg border border-live-flow-border bg-live-flow-card/60 px-2.5 py-1.5 text-xs"
                          >
                            <LiveFlowActionIcon
                              kind={step.kind}
                              className={cn(
                                "mt-0.5 size-3.5 shrink-0",
                                step.failed
                                  ? "text-live-flow-failed-fg"
                                  : step.active
                                    ? "text-live-flow-working-fg"
                                    : "text-live-flow-muted",
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-medium text-live-flow-text">
                                  {step.label}
                                </span>
                                <span className="shrink-0 text-3xs tabular-nums text-live-flow-subtle">
                                  {formatShortTime(step.timestampMs)}
                                </span>
                              </div>
                              {step.detail ? (
                                <p className="mt-0.5 truncate text-2xs text-live-flow-muted">
                                  {step.detail}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : activeGraph.activities.length === 0 ? (
                <p className="py-8 text-center text-xs text-live-flow-subtle">
                  <T>No recent events recorded.</T>
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {activeGraph.activities.map((item) => {
                    const clickable = item.threadId !== null && item.environmentId !== null;
                    const cardClass = cn(
                      "w-full rounded-xl border border-live-flow-border bg-live-flow-card/70 px-3 py-2 text-left",
                      clickable &&
                        "cursor-pointer transition-colors hover:border-live-flow-border-hover",
                    );
                    const content = (
                      <>
                        <div className="flex items-center justify-between gap-2 text-2xs text-live-flow-subtle">
                          <span className="truncate font-medium text-live-flow-secondary">
                            {item.agentTitle}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {formatShortTime(item.timestampMs)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-snug text-live-flow-text">
                          {item.summary}
                        </p>
                      </>
                    );
                    return clickable ? (
                      <button
                        key={item.id}
                        type="button"
                        className={cardClass}
                        onClick={() => handleActivityItemClick(item)}
                      >
                        {content}
                      </button>
                    ) : (
                      <div key={item.id} className={cardClass}>
                        {content}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
