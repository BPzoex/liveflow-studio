import { formatWorkingDurationLabel } from "@t3tools/client-runtime/state/models";
import { T, Var, useMessages } from "gt-react";

import { cn } from "~/lib/utils";
import { LiveFlowRoleBadge, LiveFlowStatusPill } from "./LiveFlowCanvas";
import { isFlowStatusActive, type LiveFlowNode } from "./liveFlowModel";

interface FlattenedLane {
  readonly node: LiveFlowNode;
  readonly depth: number;
}

function flattenTree(node: LiveFlowNode, depth: number, out: FlattenedLane[]) {
  out.push({ node, depth });
  for (const child of node.children) {
    flattenTree(child, depth + 1, out);
  }
}

export interface LiveFlowTimelineProps {
  readonly roots: ReadonlyArray<LiveFlowNode>;
  readonly selectedNodeId: string | null;
  readonly nowMs: number;
  readonly onSelectNode: (node: LiveFlowNode) => void;
  readonly onEnableDemo: () => void;
}

export function LiveFlowTimeline({
  roots,
  selectedNodeId,
  nowMs,
  onSelectNode,
  onEnableDemo,
}: LiveFlowTimelineProps) {
  const messages = useMessages();

  if (roots.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-live-flow-canvas px-6 text-center">
        <p className="text-sm font-medium text-live-flow-text">
          <T>No agent timeline entries yet</T>
        </p>
        <p className="mt-1 max-w-xs text-xs text-live-flow-muted">
          <T>Parallel tasks and subagent runs appear here as horizontal swimlanes.</T>
        </p>
        <button
          type="button"
          onClick={onEnableDemo}
          className="mt-4 cursor-pointer rounded-full border border-live-flow-border bg-live-flow-card px-3.5 py-1.5 text-xs font-medium text-live-flow-text transition-colors hover:border-live-flow-border-hover"
        >
          <T>Preview with Demo</T>
        </button>
      </div>
    );
  }

  return (
    <div
      data-live-flow-timeline
      className="scrollbar-gutter-both flex-1 overflow-y-auto bg-live-flow-canvas p-5"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {roots.map((root) => {
          const lanes: FlattenedLane[] = [];
          flattenTree(root, 0, lanes);
          const hasInactiveNodes = lanes.some((lane) => !lane.node.inLatestRun);

          let minStart = root.startedAtMs;
          let maxEnd = root.endedAtMs ?? Math.max(nowMs, root.updatedAtMs);
          for (const lane of lanes) {
            minStart = Math.min(minStart, lane.node.startedAtMs);
            maxEnd = Math.max(
              maxEnd,
              lane.node.endedAtMs ??
                (isFlowStatusActive(lane.node.status)
                  ? Math.max(nowMs, lane.node.startedAtMs + 1000)
                  : lane.node.updatedAtMs),
            );
          }
          const spanMs = Math.max(10_000, maxEnd - minStart);

          return (
            <div key={root.id} className="flex flex-col gap-2">
              {lanes.map(({ node, depth }) => {
                const startOffsetPct = Math.max(
                  0,
                  Math.min(92, ((node.startedAtMs - minStart) / spanMs) * 100),
                );
                const endMs =
                  node.endedAtMs ??
                  (isFlowStatusActive(node.status)
                    ? Math.max(nowMs, node.startedAtMs + 1000)
                    : node.updatedAtMs);
                const durationMs = Math.max(1000, endMs - node.startedAtMs);
                const widthPct = Math.max(
                  6,
                  Math.min(100 - startOffsetPct, (durationMs / spanMs) * 100),
                );
                const isSelected = selectedNodeId === node.id;
                const isInactive = !node.inLatestRun;

                return (
                  <button
                    key={node.id}
                    type="button"
                    data-live-flow-inactive={isInactive ? "true" : undefined}
                    onClick={() => onSelectNode(node)}
                    style={{ marginLeft: Math.min(depth, 3) * 20 }}
                    className={cn(
                      "flex cursor-pointer flex-col gap-2.5 rounded-2xl border border-live-flow-border bg-live-flow-card px-4 py-3 text-left transition-[border-color,opacity] hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                      isInactive && "border-dashed",
                      isInactive && !isSelected && "opacity-60 hover:opacity-95",
                      isSelected &&
                        "ring-1 ring-live-flow-border-hover border-live-flow-border-hover",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <LiveFlowRoleBadge role={node.role} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-live-flow-text">
                            {node.title}
                          </span>
                          {hasInactiveNodes && isInactive ? (
                            <span className="shrink-0 rounded-full bg-live-flow-inactive-bg px-2 py-0.5 text-3xs font-medium text-live-flow-inactive-fg">
                              <T>Earlier run</T>
                            </span>
                          ) : hasInactiveNodes && node.role === "subagent" ? (
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-3xs font-medium",
                                isFlowStatusActive(node.status)
                                  ? "bg-live-flow-working-bg text-live-flow-working-fg"
                                  : node.status === "failed"
                                    ? "bg-live-flow-failed-bg text-live-flow-failed-fg"
                                    : "bg-live-flow-done-bg text-live-flow-done-fg",
                              )}
                            >
                              <T>Active in run</T>
                            </span>
                          ) : null}
                        </div>
                        <div className="truncate text-xs text-live-flow-muted">
                          {node.effortLabel ? (
                            <T>
                              <Var>{node.modelLabel}</Var> · <Var>{node.effortLabel}</Var>
                            </T>
                          ) : (
                            <T>
                              <Var>{node.modelLabel}</Var> · <Var>{node.providerLabel}</Var>
                            </T>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-live-flow-subtle">
                        {formatWorkingDurationLabel(durationMs, messages)}
                      </span>
                      <LiveFlowStatusPill status={node.status} inactive={isInactive} />
                    </div>
                    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-live-flow-pill">
                      <div
                        className={cn(
                          "absolute top-0 bottom-0 rounded-full transition-all",
                          isInactive
                            ? "bg-live-flow-inactive-fg/40"
                            : node.status === "done"
                              ? "bg-live-flow-done-fg/75"
                              : node.status === "working"
                                ? "bg-live-flow-working-fg"
                                : node.status === "waiting"
                                  ? "bg-live-flow-waiting-fg/80"
                                  : node.status === "needs_you"
                                    ? "bg-live-flow-needs-fg/80"
                                    : "bg-live-flow-failed-fg/80",
                        )}
                        style={{
                          left: `${startOffsetPct}%`,
                          width: `${widthPct}%`,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
