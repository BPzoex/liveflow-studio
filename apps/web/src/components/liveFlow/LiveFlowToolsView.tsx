import { formatWorkingDurationLabel } from "@t3tools/client-runtime/state/models";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import { Box, ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { LiveFlowActionIcon } from "./LiveFlowCanvas";
import type {
  LiveFlowSkillSource,
  LiveFlowSkillUsage,
  LiveFlowToolCall,
  LiveFlowToolCategory,
} from "./liveFlowModel";

export interface LiveFlowScopedToolCall {
  readonly call: LiveFlowToolCall;
  readonly agentLabel?: string | null | undefined;
}

export interface LiveFlowToolsViewProps {
  readonly items: ReadonlyArray<LiveFlowScopedToolCall>;
  readonly skills: ReadonlyArray<LiveFlowSkillUsage>;
  readonly scopeLabel: string | null;
  readonly initialCategory?: LiveFlowToolCategory | "all" | undefined;
  readonly categoryFilter?: LiveFlowToolCategory | "all" | undefined;
  readonly onCategoryFilterChange?: ((next: LiveFlowToolCategory | "all") => void) | undefined;
}

const TOOL_CATEGORIES: ReadonlyArray<LiveFlowToolCategory> = [
  "skill",
  "mcp",
  "command",
  "file",
  "search",
  "agent",
  "other",
];

function formatShortTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatSkillSourceLabel(source: LiveFlowSkillSource, gt: ReturnType<typeof useGT>): string {
  switch (source) {
    case "skill_tool":
      return gt("Skill tool");
    case "skill_file":
      return gt("SKILL.md");
    case "context":
      return gt("Context");
    case "mention":
      return gt("Prompt");
  }
}

export function formatToolCategoryLabel(
  category: LiveFlowToolCategory,
  gt: ReturnType<typeof useGT>,
): string {
  switch (category) {
    case "skill":
      return gt("Skills");
    case "mcp":
      return gt("MCP");
    case "command":
      return gt("Shell");
    case "file":
      return gt("Files");
    case "search":
      return gt("Search");
    case "agent":
      return gt("Agents");
    case "other":
      return gt("Other");
  }
}

export function LiveFlowToolsView({
  items,
  skills,
  scopeLabel,
  initialCategory = "all",
  categoryFilter,
  onCategoryFilterChange,
}: LiveFlowToolsViewProps) {
  const gt = useGT();
  const messages = useMessages();

  const [uncontrolledFilter, setUncontrolledFilter] = useState<LiveFlowToolCategory | "all">(
    initialCategory,
  );
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());

  const activeFilter = categoryFilter ?? uncontrolledFilter;
  const setActiveFilter = (next: LiveFlowToolCategory | "all") => {
    if (onCategoryFilterChange) {
      onCategoryFilterChange(next);
    } else {
      setUncontrolledFilter(next);
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  if (items.length === 0 && skills.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <p className="text-xs text-live-flow-subtle">
          <T>No tool calls or skills recorded yet.</T>
        </p>
      </div>
    );
  }

  const categoryCounts = new Map<LiveFlowToolCategory, number>();
  for (const entry of items) {
    categoryCounts.set(entry.call.category, (categoryCounts.get(entry.call.category) ?? 0) + 1);
  }
  const availableCategories = TOOL_CATEGORIES.filter(
    (category) => (categoryCounts.get(category) ?? 0) > 0,
  );
  const showCategoryStrip = availableCategories.length >= 2 || activeFilter !== "all";
  const filteredItems =
    activeFilter === "all" ? items : items.filter((entry) => entry.call.category === activeFilter);

  return (
    <div data-live-flow-tools-view className="flex flex-col gap-4">
      {scopeLabel ? (
        <div className="truncate text-2xs font-medium text-live-flow-muted">
          <T>
            Scope: <Var>{scopeLabel}</Var>
          </T>
        </div>
      ) : null}

      {skills.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-2xs font-medium uppercase tracking-wider text-live-flow-subtle">
            <T>Skills used</T>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((skill) => {
              const skillFilterActive = activeFilter === "skill";
              return (
                <button
                  key={skill.name}
                  type="button"
                  onClick={() => setActiveFilter(skillFilterActive ? "all" : "skill")}
                  className={cn(
                    "inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                    skillFilterActive
                      ? "border-live-flow-edge-active/60 bg-live-flow-working-bg text-live-flow-working-fg"
                      : "border-live-flow-border bg-live-flow-card/70 text-live-flow-text hover:border-live-flow-border-hover",
                  )}
                >
                  <Box className="size-3 shrink-0 opacity-80" aria-hidden />
                  <span className="truncate font-medium">{skill.name}</span>
                  {skill.count > 1 ? (
                    <span className="shrink-0 tabular-nums text-live-flow-subtle">
                      <T>
                        ×<Var>{skill.count}</Var>
                      </T>
                    </span>
                  ) : null}
                  <span className="shrink-0 rounded bg-live-flow-pill px-1 py-0.5 text-3xs text-live-flow-muted">
                    {formatSkillSourceLabel(skill.source, gt)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {showCategoryStrip ? (
        <div className="flex flex-wrap gap-1" role="group" aria-label={gt("Filter tool calls")}>
          <button
            type="button"
            onClick={() => setActiveFilter("all")}
            className={cn(
              "cursor-pointer rounded-full px-2 py-0.5 text-2xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
              activeFilter === "all"
                ? "bg-live-flow-pill-active text-live-flow-text"
                : "bg-live-flow-pill text-live-flow-muted hover:text-live-flow-text",
            )}
          >
            <T>
              All (<Var>{items.length}</Var>)
            </T>
          </button>
          {availableCategories.map((category) => {
            const count = categoryCounts.get(category) ?? 0;
            const active = activeFilter === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setActiveFilter(active ? "all" : category)}
                className={cn(
                  "cursor-pointer rounded-full px-2 py-0.5 text-2xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                  active
                    ? "bg-live-flow-pill-active text-live-flow-text"
                    : "bg-live-flow-pill text-live-flow-muted hover:text-live-flow-text",
                )}
              >
                <T>
                  <Var>{formatToolCategoryLabel(category, gt)}</Var> (<Var>{count}</Var>)
                </T>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <p className="text-xs text-live-flow-subtle">
              <T>No matching calls in this filter.</T>
            </p>
            {activeFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className="cursor-pointer rounded-md bg-live-flow-pill px-2.5 py-1 text-2xs font-medium text-live-flow-text hover:bg-live-flow-pill-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
              >
                <T>Show all</T>
              </button>
            ) : null}
          </div>
        ) : (
          filteredItems.map(({ call, agentLabel }) => {
            const isExpanded = expandedIds.has(call.id);
            const durationText =
              call.durationMs === null
                ? null
                : call.durationMs < 1000
                  ? messages(msg("{ms}ms", { ms: Math.round(call.durationMs) }))
                  : formatWorkingDurationLabel(Math.max(1000, call.durationMs), messages);

            return (
              <div
                key={call.id}
                className="rounded-lg border border-live-flow-border bg-live-flow-card/65"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpanded(call.id)}
                  className="flex w-full cursor-pointer items-center gap-2 px-2.5 py-2 text-left text-xs transition-colors hover:bg-live-flow-pill/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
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
                    <span className="shrink-0 rounded-full bg-live-flow-pill px-1.5 py-0.5 text-3xs font-medium text-live-flow-secondary">
                      {call.badge}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-3xs tabular-nums text-live-flow-subtle">
                    {formatShortTime(call.timestampMs)}
                  </span>
                  {isExpanded ? (
                    <ChevronDown className="size-3.5 shrink-0 text-live-flow-subtle" aria-hidden />
                  ) : (
                    <ChevronRight className="size-3.5 shrink-0 text-live-flow-subtle" aria-hidden />
                  )}
                </button>

                {isExpanded ? (
                  <div className="flex flex-col gap-2 border-t border-live-flow-border px-2.5 py-2 text-2xs">
                    <div className="flex flex-wrap items-center gap-1.5 text-live-flow-subtle">
                      <code className="rounded bg-live-flow-pill px-1.5 py-0.5 font-mono text-live-flow-secondary">
                        {call.toolName}
                      </code>
                      {agentLabel ? (
                        <span className="truncate font-medium text-live-flow-muted">
                          {agentLabel}
                        </span>
                      ) : null}
                      {durationText ? <span className="tabular-nums">{durationText}</span> : null}
                      <span
                        className={cn(
                          "ml-auto shrink-0 font-medium",
                          call.status === "failed"
                            ? "text-live-flow-failed-fg"
                            : call.status === "running"
                              ? "text-live-flow-working-fg"
                              : "text-live-flow-done-fg",
                        )}
                      >
                        {call.status === "failed" ? (
                          <T>Failed</T>
                        ) : call.status === "running" ? (
                          <T>Running</T>
                        ) : (
                          <T>Done</T>
                        )}
                      </span>
                    </div>

                    {call.inputPreview ? (
                      <div className="flex flex-col gap-1">
                        <span className="font-medium uppercase tracking-wider text-live-flow-subtle">
                          <T>Input</T>
                        </span>
                        <pre className="max-h-36 overflow-y-auto rounded-md bg-live-flow-pill p-2 font-mono text-2xs whitespace-pre-wrap break-words text-live-flow-secondary">
                          {call.inputPreview}
                        </pre>
                      </div>
                    ) : null}

                    {call.outputPreview ? (
                      <div className="flex flex-col gap-1">
                        <span className="font-medium uppercase tracking-wider text-live-flow-subtle">
                          <T>Output</T>
                        </span>
                        <pre className="max-h-36 overflow-y-auto rounded-md bg-live-flow-pill p-2 font-mono text-2xs whitespace-pre-wrap break-words text-live-flow-secondary">
                          {call.outputPreview}
                        </pre>
                      </div>
                    ) : null}

                    {!call.inputPreview && !call.outputPreview && call.detail ? (
                      <p className="text-live-flow-muted">{call.detail}</p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
