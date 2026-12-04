import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  type EnvironmentThreadShell,
  threadRuntimeIsActive,
} from "@t3tools/client-runtime/state/shell";
import { REASONING_EFFORT_OPTION_IDS } from "@t3tools/client-runtime/state/thread-execution";
import {
  resolveT3McpToolDefinition,
  resolveT3McpToolId,
} from "@t3tools/shared/t3McpToolPresentation";
import { claudeSkillInvocation, collectToolFilePaths } from "@t3tools/shared/toolActivity";
import type {
  EnvironmentId,
  ModelSelection,
  OrchestrationV2Subagent,
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
  ProjectId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { msg } from "gt-react";

import { m, type MessageResolver } from "~/i18n/messages";

export type LiveFlowStatus = "working" | "waiting" | "needs_you" | "done" | "failed";

export type LiveFlowActionKind =
  | "run"
  | "edit"
  | "search"
  | "delegate"
  | "think"
  | "plan"
  | "message"
  | "wait"
  | "alert"
  | "done";

export interface LiveFlowAction {
  readonly text: string;
  readonly kind: LiveFlowActionKind;
}

export interface LiveFlowStep {
  readonly id: string;
  readonly timestampMs: number;
  readonly kind: LiveFlowActionKind;
  readonly label: string;
  readonly detail: string | null;
  readonly active: boolean;
  readonly failed: boolean;
}

export type LiveFlowToolCategory =
  | "skill"
  | "mcp"
  | "command"
  | "file"
  | "search"
  | "agent"
  | "other";

export type LiveFlowSkillSource = "skill_tool" | "skill_file" | "context" | "mention";

export interface LiveFlowToolCall {
  readonly id: string;
  readonly timestampMs: number;
  readonly durationMs: number | null;
  readonly category: LiveFlowToolCategory;
  readonly kind: LiveFlowActionKind;
  readonly label: string;
  readonly toolName: string;
  readonly badge: string | null;
  readonly detail: string | null;
  readonly inputPreview: string | null;
  readonly outputPreview: string | null;
  readonly status: "running" | "done" | "failed";
}

export interface LiveFlowSkillUsage {
  readonly name: string;
  readonly count: number;
  readonly source: LiveFlowSkillSource;
  readonly lastUsedAtMs: number;
}

export type LiveFlowEdgeKind = "delegation" | "result" | "message";

export interface LiveFlowEdge {
  readonly id: string;
  readonly kind: LiveFlowEdgeKind;
  readonly sourceId: string;
  readonly targetId: string;
  readonly label: string;
  readonly detail: string | null;
  readonly active: boolean;
  readonly failed: boolean;
  readonly timestampMs: number;
}

export interface LiveFlowCommunication {
  readonly id: string;
  readonly direction: "outgoing" | "incoming";
  readonly kind: LiveFlowEdgeKind;
  readonly peerNodeId: string;
  readonly peerTitle: string;
  readonly label: string;
  readonly detail: string | null;
  readonly timestampMs: number;
}

export interface LiveFlowNode {
  readonly id: string;
  readonly threadId: ThreadId | null;
  readonly environmentId: EnvironmentId | null;
  readonly projectId: ProjectId | null;
  readonly title: string;
  readonly role: "orchestrator" | "subagent";
  readonly providerLabel: string;
  readonly modelLabel: string;
  readonly effortLabel: string | null;
  readonly agentBadgeLabel: string | null;
  readonly status: LiveFlowStatus;
  /** Whether this agent was active in the workflow's latest user-message run (or is currently live). */
  readonly inLatestRun: boolean;
  /** Quiet single-line status shown only while working, waiting, or needs_you; null when done. */
  readonly activityLine: string | null;
  readonly currentAction: LiveFlowAction | null;
  readonly recentSteps: ReadonlyArray<LiveFlowStep>;
  readonly toolCalls: ReadonlyArray<LiveFlowToolCall>;
  readonly usedSkills: ReadonlyArray<LiveFlowSkillUsage>;
  readonly communications: ReadonlyArray<LiveFlowCommunication>;
  readonly startedAtMs: number;
  readonly endedAtMs: number | null;
  readonly updatedAtMs: number;
  readonly prompt: string | null;
  readonly resultSummary: string | null;
  readonly branch: string | null;
  readonly children: ReadonlyArray<LiveFlowNode>;
}

export type LiveFlowActivityKind =
  | "delegation"
  | "result"
  | "tool"
  | "status"
  | "message"
  | "error";

export interface LiveFlowActivityItem {
  readonly id: string;
  readonly timestampMs: number;
  readonly agentTitle: string;
  readonly kind: LiveFlowActivityKind;
  readonly summary: string;
  readonly threadId: ThreadId | null;
  readonly environmentId: EnvironmentId | null;
}

export interface LiveFlowWorkflow {
  readonly id: string;
  readonly title: string;
  readonly projectId: ProjectId | null;
  readonly rootThreadRef: ScopedThreadRef | null;
  readonly root: LiveFlowNode;
  readonly edges: ReadonlyArray<LiveFlowEdge>;
  readonly agentCount: number;
  readonly activeRunAgentCount: number;
  readonly workingCount: number;
  readonly waitingCount: number;
  readonly needsYouCount: number;
  readonly idleCount: number;
  readonly failedCount: number;
  readonly inactiveCount: number;
  readonly isActive: boolean;
  readonly hasAttention: boolean;
  readonly activeModels: ReadonlyArray<string>;
  readonly currentRunModels: ReadonlyArray<string>;
  readonly inactiveModels: ReadonlyArray<string>;
  readonly allModels: ReadonlyArray<string>;
  readonly updatedAtMs: number;
}

export interface LiveFlowTelemetrySummary {
  readonly workingAgents: number;
  readonly waitingAgents: number;
  readonly needsYouAgents: number;
  readonly idleAgents: number;
  readonly failedAgents: number;
  readonly inactiveAgents: number;
  readonly activeRunAgents: number;
  readonly totalAgents: number;
  readonly activeModels: ReadonlyArray<string>;
  readonly currentRunModels: ReadonlyArray<string>;
  readonly inactiveModels: ReadonlyArray<string>;
  readonly flowModels: ReadonlyArray<string>;
  readonly otherActiveCount: number;
}

export interface LiveFlowGraph {
  readonly workflows: ReadonlyArray<LiveFlowWorkflow>;
  readonly visibleWorkflows: ReadonlyArray<LiveFlowWorkflow>;
  readonly selectedFlowId: "all-active" | string | null;
  readonly roots: ReadonlyArray<LiveFlowNode>;
  readonly edges: ReadonlyArray<LiveFlowEdge>;
  readonly summary: LiveFlowTelemetrySummary;
  readonly activities: ReadonlyArray<LiveFlowActivityItem>;
  readonly activeCount: number;
  readonly totalCount: number;
}

export interface BuildLiveFlowGraphInput {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly selectedProjectId: ProjectId | null;
  readonly activeThreadRef: ScopedThreadRef | null;
  readonly selectedFlowId?: "auto" | "all-active" | string;
  readonly projectionsByThreadKey?: ReadonlyMap<string, OrchestrationV2ThreadProjection>;
  readonly activeProjection?: OrchestrationV2ThreadProjection | null;
  readonly nowMs: number;
  readonly resolve?: MessageResolver;
}

export interface TargetFlowRefsInput {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly selectedProjectId: ProjectId | null;
  readonly activeThreadRef: ScopedThreadRef | null;
  readonly selectedFlowId: "auto" | "all-active" | string;
  readonly primaryRootProjection?: OrchestrationV2ThreadProjection | null;
  readonly maxSecondaryRefs?: number;
}

export interface TargetFlowRefsResult {
  readonly primaryRootRef: ScopedThreadRef | null;
  readonly secondaryRefs: ReadonlyArray<ScopedThreadRef>;
}

const MAX_ACTIVITY_ITEMS = 60;
const MAX_RECENT_STEPS = 6;
const MAX_TOOL_CALLS = 60;
const GEMINI_NOISE_SUFFIXES = new Set([
  "preview",
  "latest",
  "exp",
  "high",
  "low",
  "medium",
  "orchestrator",
  "neon",
  "hydrogen",
]);

function toEpochMs(value: DateTime.Utc | string | null | undefined, fallback: number): number {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (value != null && DateTime.isDateTime(value)) {
    return DateTime.toEpochMillis(value);
  }
  return fallback;
}

function truncateLine(text: string | null | undefined, maxLength = 96): string | null {
  if (!text) return null;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length === 0) return null;
  return normalized.length <= maxLength
    ? normalized
    : `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function stripMarkdown(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/[*_`#>]+/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function cleanDisplaySummary(text: string | null | undefined, maxLength = 280): string | null {
  if (!text) return null;
  const cleaned = text
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/[*_`#>]+/gu, "")
    .replace(/(?:^|\n)\s*(?:[-•*]|\d+\.)\s+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.length <= maxLength ? cleaned : `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

function cleanCommandPreview(cmd: string | null | undefined): string {
  if (!cmd) return "";
  let s = cmd.trim();
  const pwshMatch =
    /^"?[^"\n]*(?:pwsh|powershell)(?:\.exe)?"?\s+(?:-\w+\s+)*-(?:Command|c)\s+"?([\s\S]*)$/iu.exec(
      s,
    );
  if (pwshMatch?.[1]) {
    s = pwshMatch[1].replace(/^[@'" \r\n]+/u, "");
  }
  s = s.replace(/^(?:\$\w+\s*=\s*[^;\n]+;\s*)+/iu, "").trim();
  const lines = s
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(
      (line) => line.length > 0 && line !== "@'" && line !== "'@" && !/^\$\w+\s*=/u.test(line),
    );
  const first = lines[0] ?? s;
  return truncateLine(first, 64) ?? "";
}

function summarizeCommandExecution(
  rawInput: string | null | undefined,
  active: boolean,
  resolve: MessageResolver,
): { readonly label: string; readonly detail: string | null } {
  const preview = cleanCommandPreview(rawInput);
  const lower = preview.toLowerCase();
  if (/^(?:rg|select-string|grep|findstr)\b/u.test(lower)) {
    return {
      label: active ? resolve(msg("Searching codebase")) : resolve(msg("Searched codebase")),
      detail: preview,
    };
  }
  if (/^(?:get-content|cat|head|tail|get-childitem|ls|dir)\b/u.test(lower)) {
    return {
      label: active
        ? resolve(msg("Reading workspace files"))
        : resolve(msg("Read workspace files")),
      detail: preview,
    };
  }
  if (/^git\s+status\b/u.test(lower)) {
    return {
      label: active ? resolve(msg("Checking git status")) : resolve(msg("Checked git status")),
      detail: preview,
    };
  }
  if (/^git\s+(?:diff|show|log)\b/u.test(lower)) {
    return {
      label: active ? resolve(msg("Inspecting git diff")) : resolve(msg("Inspected git diff")),
      detail: preview,
    };
  }
  if (/(?:vp\s+test|pnpm\s+test|vitest|pytest)/u.test(lower)) {
    return {
      label: active ? resolve(msg("Running tests")) : resolve(msg("Ran tests")),
      detail: preview,
    };
  }
  if (/(?:vp\s+lint|eslint|oxlint)/u.test(lower)) {
    return {
      label: active ? resolve(msg("Running linter")) : resolve(msg("Ran linter")),
      detail: preview,
    };
  }
  if (/(?:vp\s+run\s+build|pnpm\s+build|\btsc\b|effect-tsgo)/u.test(lower)) {
    return {
      label: active ? resolve(msg("Building project")) : resolve(msg("Built project")),
      detail: preview,
    };
  }
  const label = preview
    ? active
      ? resolve(msg("Running: {cmd}", { cmd: preview }))
      : resolve(msg("Ran: {cmd}", { cmd: preview }))
    : active
      ? resolve(msg("Running command"))
      : resolve(msg("Ran command"));
  return { label, detail: truncateLine(rawInput, 120) };
}

function baseFileName(pathValue: string | null | undefined): string {
  if (!pathValue) return "";
  const cleaned = pathValue.trim().replace(/^\/([a-zA-Z]:)/u, "$1");
  const parts = cleaned.split(/[\\/]/u);
  return parts[parts.length - 1] ?? cleaned;
}

function shortToolToken(toolName: string | null | undefined): string {
  if (!toolName) return "tool";
  const dotIdx = toolName.lastIndexOf(".");
  return dotIdx !== -1 && dotIdx < toolName.length - 1 ? toolName.slice(dotIdx + 1) : toolName;
}

function capitalizeWord(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const KNOWN_PROVIDER_NAMES: ReadonlyArray<readonly [needle: string, label: string]> = [
  ["antigravity", "Antigravity"],
  ["codex", "Codex"],
  ["claude", "Claude"],
  ["cursor", "Cursor"],
  ["gemini", "Gemini"],
  ["opencode", "OpenCode"],
  ["kiro", "Kiro"],
  ["grok", "Grok"],
  ["pi", "Pi"],
];

export function formatProviderName(
  providerInstanceId: string,
  driver?: string | null,
  resolve: MessageResolver = m,
): string {
  const probe = `${providerInstanceId} ${driver ?? ""}`.toLowerCase();
  for (const [needle, label] of KNOWN_PROVIDER_NAMES) {
    if (probe.includes(needle)) return label;
  }

  const source = (driver ?? providerInstanceId).trim();
  const token = source.split(/[:\-_/]/).find((part) => part.trim().length > 0);
  return token ? capitalizeWord(token.trim()) : resolve(msg("Agent"));
}

export function formatShortModelName(
  model: string | null | undefined,
  resolve: MessageResolver = m,
): string {
  if (!model) return resolve(msg("Default"));
  let cleaned = model.trim();
  if (!cleaned) return resolve(msg("Default"));

  const slashIndex = cleaned.lastIndexOf("/");
  if (slashIndex !== -1 && slashIndex < cleaned.length - 1) {
    cleaned = cleaned.slice(slashIndex + 1);
  }
  cleaned = cleaned
    .replace(/-\d{8}$/u, "")
    .replace(/-\d{4}-\d{2}-\d{2}$/u, "")
    .replace(/@.*$/u, "");

  const lower = cleaned.toLowerCase();
  if (lower === "gemini-pro-orchestrator-neon" || lower.endsWith("-orchestrator-neon")) {
    return resolve(msg("Neon"));
  }
  if (lower.startsWith("gpt-")) {
    const rest = cleaned.slice(4);
    const parts = rest.split("-").filter((part) => part.length > 0);
    if (parts.length === 0) return "GPT";
    const [head, ...tail] = parts;
    const formattedTail = tail.map((part) => (/^\d/u.test(part) ? part : capitalizeWord(part)));
    return formattedTail.length > 0 ? `GPT-${head} ${formattedTail.join(" ")}` : `GPT-${head}`;
  }
  if (/^o[1-9](-|$)/u.test(lower)) {
    return cleaned;
  }
  if (lower.startsWith("claude-")) {
    const parts = cleaned.slice(7).split("-");
    const versionDigits: string[] = [];
    const words: string[] = [];
    for (const part of parts) {
      if (/^\d+$/u.test(part)) {
        versionDigits.push(part);
      } else if (part.length > 0) {
        words.push(capitalizeWord(part));
      }
    }
    const version = versionDigits.length > 0 ? ` ${versionDigits.join(".")}` : "";
    return `Claude ${words.join(" ")}${version}`.trim();
  }
  if (lower.startsWith("gemini-")) {
    const parts = cleaned
      .slice(7)
      .split("-")
      .filter((part) => part.length > 0 && !GEMINI_NOISE_SUFFIXES.has(part.toLowerCase()));
    const formatted = parts.map((part) => (/^\d/u.test(part) ? part : capitalizeWord(part)));
    return formatted.length > 0 ? `Gemini ${formatted.join(" ")}`.trim() : resolve(msg("Gemini"));
  }
  return cleaned
    .split("-")
    .map((part) => (/^\d/u.test(part) ? part : capitalizeWord(part)))
    .join(" ");
}

const EFFORT_OPTION_ID_SET = new Set<string>([...REASONING_EFFORT_OPTION_IDS, "thinkingEffort"]);

export function formatEffortLabel(
  options: ModelSelection["options"] | Readonly<Record<string, unknown>> | null | undefined,
  resolve: MessageResolver = m,
): string | null {
  if (!options) return null;
  let rawValue: string | undefined;
  if (Array.isArray(options)) {
    const match = options.find(
      (entry) =>
        EFFORT_OPTION_ID_SET.has(entry.id) &&
        typeof entry.value === "string" &&
        entry.value.trim().length > 0,
    );
    if (match && typeof match.value === "string") {
      rawValue = match.value;
    }
  } else if (typeof options === "object") {
    for (const [key, val] of Object.entries(options)) {
      if (EFFORT_OPTION_ID_SET.has(key) && typeof val === "string" && val.trim().length > 0) {
        rawValue = val;
        break;
      }
    }
  }
  if (!rawValue) return null;
  const normalized = rawValue.trim().toLowerCase();
  switch (normalized) {
    case "xhigh":
    case "extra_high":
    case "extra-high":
      return resolve(msg("Extra high"));
    case "high":
      return resolve(msg("High"));
    case "max":
      return resolve(msg("Max"));
    case "medium":
      return resolve(msg("Medium"));
    case "low":
      return resolve(msg("Low"));
    case "minimal":
      return resolve(msg("Minimal"));
    case "ultra":
      return resolve(msg("Ultra"));
    case "none":
    case "off":
      return null;
    default:
      return capitalizeWord(normalized.replace(/[_-]+/gu, " "));
  }
}

export function isFlowStatusActive(status: LiveFlowStatus): boolean {
  return status === "working" || status === "waiting" || status === "needs_you";
}

function isTurnItemActive(status: OrchestrationV2TurnItem["status"]): boolean {
  return status === "pending" || status === "running" || status === "waiting";
}

export function deriveThreadFlowStatus(
  shell: Pick<
    EnvironmentThreadShell,
    | "hasPendingApprovals"
    | "hasPendingUserInput"
    | "pendingSubagentRequest"
    | "runtime"
    | "latestRun"
    | "blockedOnThreadWait"
    | "pendingBackgroundTasks"
  >,
): LiveFlowStatus {
  if (
    shell.hasPendingApprovals ||
    shell.hasPendingUserInput ||
    shell.pendingSubagentRequest != null
  ) {
    return "needs_you";
  }
  if (
    shell.blockedOnThreadWait === true ||
    shell.runtime?.status === "waiting" ||
    (!threadRuntimeIsActive(shell.runtime) &&
      shell.pendingBackgroundTasks.some((task) => task.kind === "subagent"))
  ) {
    return "waiting";
  }
  if (threadRuntimeIsActive(shell.runtime)) {
    return "working";
  }
  if (shell.runtime?.status === "failed" || shell.latestRun?.status === "failed") {
    return "failed";
  }
  return "done";
}

function deriveSubagentStatus(status: OrchestrationV2Subagent["status"]): LiveFlowStatus {
  switch (status) {
    case "pending":
    case "running":
      return "working";
    case "waiting":
      return "waiting";
    case "failed":
    case "cancelled":
    case "interrupted":
      return "failed";
    case "idle":
    case "completed":
      return "done";
  }
}

function deriveShellAction(
  shell: EnvironmentThreadShell,
  status: LiveFlowStatus,
  resolve: MessageResolver,
): LiveFlowAction | null {
  if (status === "done") return null;
  if (status === "failed") {
    const err = truncateLine(shell.runtime?.lastError, 72);
    return err ? { text: err, kind: "alert" } : { text: resolve(msg("Run failed")), kind: "alert" };
  }
  if (status === "needs_you") {
    return {
      text:
        shell.hasPendingApprovals || shell.pendingSubagentRequest === "approval"
          ? resolve(msg("Waiting for approval"))
          : resolve(msg("Waiting for user input")),
      kind: "alert",
    };
  }
  if (status === "waiting") {
    const subagentTask = shell.pendingBackgroundTasks.find((task) => task.kind === "subagent");
    return {
      text:
        truncateLine(subagentTask?.description, 72) ?? resolve(msg("Waiting on delegated task")),
      kind: "wait",
    };
  }
  const activeTask = shell.pendingBackgroundTasks.find(
    (task) => task.description && task.description.trim().length > 0,
  );
  return {
    text:
      truncateLine(activeTask?.description, 72) ??
      truncateLine(shell.latestRun?.providerStartingLabel, 72) ??
      resolve(msg("Working on turn")),
    kind: "run",
  };
}

const SKILL_SOURCE_PRIORITY: Record<LiveFlowSkillSource, number> = {
  skill_tool: 4,
  skill_file: 3,
  context: 2,
  mention: 1,
};

interface MutableSkillUsage {
  name: string;
  count: number;
  source: LiveFlowSkillSource;
  lastUsedAtMs: number;
}

export function extractSkillNameFromPath(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  const cleaned = rawPath.trim().replace(/^["'`]+|["'`,;]+$/gu, "");
  const match = /(?:^|[\\/])([^\\/]+)[\\/]SKILL\.md$/iu.exec(cleaned);
  const folder = match?.[1]?.trim();
  if (!folder || folder === "." || folder === "..") return null;
  return folder;
}

function extractToolCandidatePaths(
  input: unknown,
  extraPath?: string | null,
): ReadonlyArray<string> {
  const candidates = new Set<string>(collectToolFilePaths({ input }));
  if (extraPath) candidates.add(extraPath);
  if (typeof input === "object" && input !== null) {
    const record = input as Record<string, unknown>;
    for (const key of ["Path", "path", "filePath", "file_path", "fileName", "targetFile"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim().length > 0) {
        candidates.add(value.trim());
      }
    }
  }
  return [...candidates];
}

function extractSkillNamesFromCommand(
  rawCommand: string | null | undefined,
): ReadonlyArray<string> {
  if (!rawCommand) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  const pattern = /([^\s"'`;|&<>()]+[\\/])?([a-zA-Z0-9._-]+)[\\/]SKILL\.md\b/giu;
  for (const match of rawCommand.matchAll(pattern)) {
    const folder = match[2]?.trim();
    if (!folder || folder === "." || folder === "..") continue;
    const key = folder.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(folder);
  }
  return found;
}

function extractHyphenatedSkillMentions(text: string | null | undefined): ReadonlyArray<string> {
  if (!text) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  const pattern = /(?:^|\s)\$([a-z][a-z0-9]*(?:-[a-z0-9]+)+)(?=\s|$|[.,:;!?])/gu;
  for (const match of text.matchAll(pattern)) {
    const slug = match[1]?.trim();
    if (!slug) continue;
    const key = slug.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(slug);
  }
  return found;
}

function parseExternalMcpTool(
  toolName: string | null | undefined,
): { readonly server: string; readonly tool: string } | null {
  if (!toolName) return null;
  const trimmed = toolName.trim();
  const doubleUnderscore = /^mcp__(?<server>.+?)__(?<tool>.+)$/iu.exec(trimmed);
  if (doubleUnderscore?.groups?.server && doubleUnderscore.groups.tool) {
    return {
      server: doubleUnderscore.groups.server,
      tool: doubleUnderscore.groups.tool,
    };
  }
  const singleUnderscore = /^mcp_(?<server>[a-z0-9-]+)_(?<tool>.+)$/iu.exec(trimmed);
  if (singleUnderscore?.groups?.server && singleUnderscore.groups.tool) {
    return {
      server: singleUnderscore.groups.server,
      tool: singleUnderscore.groups.tool,
    };
  }
  return null;
}

function formatStructuredPreview(value: unknown, maxLength = 600): string | null {
  if (value == null) return null;
  let raw = "";
  if (typeof value === "string") {
    raw = value.trim();
  } else if (Array.isArray(value)) {
    const textParts: string[] = [];
    for (const entry of value.slice(0, 6)) {
      if (
        typeof entry === "object" &&
        entry !== null &&
        "text" in entry &&
        typeof (entry as { readonly text?: unknown }).text === "string"
      ) {
        textParts.push((entry as { readonly text: string }).text);
      }
    }
    if (textParts.length > 0) {
      raw = textParts.join("\n").trim();
    } else {
      try {
        raw = JSON.stringify(value, null, 2);
      } catch {
        return null;
      }
    }
  } else if (typeof value === "object") {
    try {
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length === 0) return null;
      if (
        entries.length <= 6 &&
        entries.every(([, val]) => typeof val !== "object" || val === null)
      ) {
        raw = entries.map(([key, val]) => `${key}: ${String(val)}`).join("\n");
      } else {
        raw = JSON.stringify(value, null, 2);
      }
    } catch {
      return null;
    }
  } else {
    raw = String(value);
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.length <= maxLength ? trimmed : `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}

function recordSkillUsage(
  skillMap: Map<string, MutableSkillUsage>,
  rawName: string | null | undefined,
  source: LiveFlowSkillSource,
  timestampMs: number,
  countDelta = 1,
): void {
  const trimmed = rawName?.trim();
  if (!trimmed) return;
  const key = trimmed.toLowerCase();
  const existing = skillMap.get(key);
  if (!existing) {
    skillMap.set(key, {
      name: trimmed,
      count: countDelta,
      source,
      lastUsedAtMs: timestampMs,
    });
    return;
  }
  existing.count += countDelta;
  if (timestampMs > existing.lastUsedAtMs) {
    existing.lastUsedAtMs = timestampMs;
  }
  if (SKILL_SOURCE_PRIORITY[source] > SKILL_SOURCE_PRIORITY[existing.source]) {
    existing.source = source;
    existing.name = trimmed;
  }
}

function sortSkillUsages(
  skillMap: ReadonlyMap<string, MutableSkillUsage>,
): ReadonlyArray<LiveFlowSkillUsage> {
  return [...skillMap.values()].sort((left, right) => {
    const priorityDiff = SKILL_SOURCE_PRIORITY[right.source] - SKILL_SOURCE_PRIORITY[left.source];
    if (priorityDiff !== 0) return priorityDiff;
    if (right.lastUsedAtMs !== left.lastUsedAtMs) return right.lastUsedAtMs - left.lastUsedAtMs;
    return left.name.localeCompare(right.name);
  });
}

function extractMentionSkillsList(
  text: string | null | undefined,
  timestampMs: number,
): ReadonlyArray<LiveFlowSkillUsage> {
  return extractHyphenatedSkillMentions(text).map((name) => ({
    name,
    count: 1,
    source: "mention" as const,
    lastUsedAtMs: timestampMs,
  }));
}

export function mergeSkillUsageLists(
  ...lists: ReadonlyArray<ReadonlyArray<LiveFlowSkillUsage>>
): ReadonlyArray<LiveFlowSkillUsage> {
  const skillMap = new Map<string, MutableSkillUsage>();
  for (const list of lists) {
    for (const item of list) {
      recordSkillUsage(skillMap, item.name, item.source, item.lastUsedAtMs, item.count);
    }
  }
  return sortSkillUsages(skillMap);
}

function summarizeToolAction(
  toolName: string | null | undefined,
  input: unknown,
  isLive: boolean,
  resolve: MessageResolver,
): { readonly label: string; readonly detail: string | null; readonly kind: LiveFlowActionKind } {
  const short = shortToolToken(toolName).toLowerCase();
  let pathHint = "";
  let detail: string | null = null;
  if (typeof input === "object" && input !== null) {
    const record = input as Record<string, unknown>;
    const rawPath = record.Path ?? record.path ?? record.fileName ?? record.targetFile;
    if (typeof rawPath === "string") {
      pathHint = baseFileName(rawPath);
    }
    const entries = Object.entries(record).slice(0, 2);
    if (entries.length > 0) {
      detail = truncateLine(entries.map(([key, val]) => `${key}: ${String(val)}`).join(", "), 110);
    }
  } else if (typeof input === "string") {
    detail = truncateLine(input, 110);
  }

  const skillInv = claudeSkillInvocation(toolName, input);
  if (skillInv) {
    return {
      label: isLive
        ? resolve(msg("Loading skill: {name}", { name: skillInv.name }))
        : resolve(msg("Used skill: {name}", { name: skillInv.name })),
      detail: skillInv.args ?? detail,
      kind: "plan",
    };
  }

  if (short === "read" || short === "read_file" || short === "view_file") {
    for (const candidatePath of extractToolCandidatePaths(input)) {
      const skillName = extractSkillNameFromPath(candidatePath);
      if (skillName) {
        return {
          label: isLive
            ? resolve(msg("Reading skill: {name}", { name: skillName }))
            : resolve(msg("Read skill: {name}", { name: skillName })),
          detail,
          kind: "plan",
        };
      }
    }
    const label = pathHint
      ? isLive
        ? resolve(msg("Reading {fileName}", { fileName: pathHint }))
        : resolve(msg("Read {fileName}", { fileName: pathHint }))
      : isLive
        ? resolve(msg("Reading file"))
        : resolve(msg("Read file"));
    return { label, detail, kind: "search" };
  }

  const t3Def = resolveT3McpToolDefinition(toolName, input);
  if (t3Def) {
    const kind: LiveFlowActionKind =
      t3Def.summaryAction === "delegate" ||
      t3Def.summaryAction === "task-status" ||
      t3Def.summaryAction === "task-cancel"
        ? "delegate"
        : t3Def.summaryAction.startsWith("thread")
          ? "message"
          : t3Def.summaryAction.startsWith("schedule")
            ? "plan"
            : "run";
    return {
      label: resolve(
        msg("{action} {target}", {
          action: isLive ? t3Def.labels[1] : t3Def.labels[2],
          target: t3Def.labels[3],
        }),
      ),
      detail,
      kind,
    };
  }

  const externalMcp = parseExternalMcpTool(toolName);
  if (externalMcp) {
    const readableMcpTool = externalMcp.tool.replace(/[_-]+/gu, " ");
    return {
      label: isLive
        ? resolve(msg("Calling {tool}", { tool: readableMcpTool }))
        : resolve(msg("Called {tool}", { tool: readableMcpTool })),
      detail,
      kind: "run",
    };
  }

  if (
    short === "write_file" ||
    short === "edit_file" ||
    short === "write" ||
    short === "edit" ||
    short === "replace_file_content"
  ) {
    const label = pathHint
      ? isLive
        ? resolve(msg("Editing {fileName}", { fileName: pathHint }))
        : resolve(msg("Edited {fileName}", { fileName: pathHint }))
      : isLive
        ? resolve(msg("Editing file"))
        : resolve(msg("Edited file"));
    return { label, detail, kind: "edit" };
  }
  if (short === "run_command" || short === "bash" || short === "exec") {
    return {
      label: isLive ? resolve(msg("Running command")) : resolve(msg("Ran command")),
      detail,
      kind: "run",
    };
  }
  if (short === "delegate_task" || short === "invoke_subagent" || short === "spawn_agent") {
    return {
      label: isLive ? resolve(msg("Delegating task")) : resolve(msg("Delegated task")),
      detail,
      kind: "delegate",
    };
  }
  if (short === "search_web" || short === "web_search" || short === "grep_search") {
    return {
      label: isLive ? resolve(msg("Searching")) : resolve(msg("Searched")),
      detail,
      kind: "search",
    };
  }
  if (short === "update_steps") {
    return {
      label: isLive ? resolve(msg("Updating plan")) : resolve(msg("Updated plan")),
      detail,
      kind: "plan",
    };
  }
  const readableTool = shortToolToken(toolName).replace(/[_-]+/gu, " ");
  return {
    label: isLive
      ? resolve(msg("Using {tool}", { tool: readableTool }))
      : resolve(msg("Used {tool}", { tool: readableTool })),
    detail,
    kind: "run",
  };
}

function summarizeTurnItemForAction(
  item: OrchestrationV2TurnItem,
  resolve: MessageResolver,
): {
  readonly label: string;
  readonly detail: string | null;
  readonly kind: LiveFlowActionKind;
  readonly isSignificantStep: boolean;
} | null {
  const active = isTurnItemActive(item.status);
  switch (item.type) {
    case "approval_request": {
      const prompt = truncateLine(item.prompt ?? item.reason, 64);
      return {
        label: prompt
          ? resolve(msg("Approve: {prompt}", { prompt }))
          : resolve(msg("Approval requested")),
        detail: truncateLine(item.reason ?? item.prompt, 120),
        kind: "alert",
        isSignificantStep: true,
      };
    }
    case "user_input_request":
      return {
        label: resolve(msg("Waiting for your answer")),
        detail: truncateLine(item.questions[0]?.question, 120),
        kind: "alert",
        isSignificantStep: true,
      };
    case "command_execution": {
      const cmdSummary = summarizeCommandExecution(item.input, active, resolve);
      return {
        label: cmdSummary.label,
        detail: cmdSummary.detail,
        kind: "run",
        isSignificantStep: true,
      };
    }
    case "file_change": {
      const name = baseFileName(item.fileName) || item.fileName;
      const extraCount = Math.max(0, (item.changes?.length ?? 1) - 1);
      const display = extraCount > 0 ? `${name} (+${extraCount})` : name;
      return {
        label: active
          ? resolve(msg("Editing {fileName}", { fileName: display }))
          : resolve(msg("Edited {fileName}", { fileName: display })),
        detail: item.fileName,
        kind: "edit",
        isSignificantStep: true,
      };
    }
    case "subagent": {
      const title = truncateLine(item.title ?? item.prompt, 44) ?? resolve(msg("Worker"));
      return {
        label: active
          ? resolve(msg("Assigning: {title}", { title }))
          : resolve(msg("Assigned: {title}", { title })),
        detail: truncateLine(item.prompt, 120),
        kind: "delegate",
        isSignificantStep: true,
      };
    }
    case "dynamic_tool": {
      const tool = summarizeToolAction(item.toolName, item.input, active, resolve);
      return { ...tool, isSignificantStep: true };
    }
    case "file_search": {
      const pattern = truncateLine(item.pattern, 44);
      return {
        label: pattern
          ? resolve(msg("Searching: {pattern}", { pattern }))
          : resolve(msg("Searching files")),
        detail: pattern,
        kind: "search",
        isSignificantStep: true,
      };
    }
    case "web_search": {
      const pattern = truncateLine(item.patterns?.[0], 44);
      return {
        label: pattern
          ? resolve(msg("Web: {pattern}", { pattern }))
          : resolve(msg("Searching web")),
        detail: pattern,
        kind: "search",
        isSignificantStep: true,
      };
    }
    case "todo_list": {
      const total = item.steps.length;
      const completed = item.steps.filter((step) => step.status === "completed").length;
      const runningStep = item.steps.find((step) => step.status === "running");
      return {
        label: runningStep
          ? (truncateLine(runningStep.text, 56) ?? resolve(msg("Executing plan")))
          : resolve(msg("Plan {done}/{total}", { done: completed, total })),
        detail: runningStep?.text ?? null,
        kind: "plan",
        isSignificantStep: false,
      };
    }
    case "handoff": {
      const provider = formatProviderName(item.toProviderInstanceId, undefined, resolve);
      return {
        label: resolve(msg("Handoff to {provider}", { provider })),
        detail: truncateLine(item.summary, 120),
        kind: "delegate",
        isSignificantStep: true,
      };
    }
    case "error":
      return {
        label: truncateLine(item.failure.message, 64) ?? resolve(msg("Provider error")),
        detail: truncateLine(item.failure.message, 120),
        kind: "alert",
        isSignificantStep: true,
      };
    case "reasoning":
      return active
        ? {
            label: resolve(msg("Thinking…")),
            detail: truncateLine(stripMarkdown(item.text), 110),
            kind: "think",
            isSignificantStep: false,
          }
        : null;
    case "assistant_message":
      return item.streaming
        ? {
            label: resolve(msg("Responding…")),
            detail: truncateLine(stripMarkdown(item.text), 110),
            kind: "message",
            isSignificantStep: false,
          }
        : null;
    default:
      return null;
  }
}

interface ProjectionTelemetry {
  readonly currentAction: LiveFlowAction | null;
  readonly recentSteps: ReadonlyArray<LiveFlowStep>;
  readonly toolCalls: ReadonlyArray<LiveFlowToolCall>;
  readonly usedSkills: ReadonlyArray<LiveFlowSkillUsage>;
  readonly failedMessage: string | null;
}

function buildToolCallFromItem(input: {
  readonly item: OrchestrationV2TurnItem;
  readonly label: string;
  readonly detail: string | null;
  readonly kind: LiveFlowActionKind;
  readonly active: boolean;
  readonly itemUpdatedMs: number;
  readonly nowMs: number;
  readonly resolve: MessageResolver;
  readonly skillMap: Map<string, MutableSkillUsage>;
}): LiveFlowToolCall | null {
  const { item, label, detail, kind, active, itemUpdatedMs, nowMs, resolve, skillMap } = input;
  const startedMs = toEpochMs(item.startedAt ?? item.updatedAt, itemUpdatedMs);
  const endedMs = active ? nowMs : toEpochMs(item.completedAt ?? item.updatedAt, startedMs);
  const durationMs = Math.max(0, endedMs - startedMs);
  const itemFailed =
    item.status === "failed" ||
    (item.type === "command_execution" &&
      (Boolean(item.outputIndicatesFailure) ||
        (typeof item.exitCode === "number" && item.exitCode !== 0)));
  const status: LiveFlowToolCall["status"] = itemFailed ? "failed" : active ? "running" : "done";

  switch (item.type) {
    case "dynamic_tool": {
      let category: LiveFlowToolCategory = "other";
      let badge: string | null = null;
      let toolName = item.toolName ?? "tool";
      const skillInv = claudeSkillInvocation(item.toolName, item.input);
      if (skillInv) {
        category = "skill";
        badge = skillInv.name;
        toolName = item.toolName ?? "Skill";
        recordSkillUsage(skillMap, skillInv.name, "skill_tool", itemUpdatedMs);
      } else {
        const short = shortToolToken(item.toolName).toLowerCase();
        const isReadTool = short === "read" || short === "read_file" || short === "view_file";
        let matchedSkillPath: string | null = null;
        if (isReadTool) {
          for (const candidatePath of extractToolCandidatePaths(item.input, item.viewedImagePath)) {
            const skillName = extractSkillNameFromPath(candidatePath);
            if (skillName) {
              matchedSkillPath = skillName;
              break;
            }
          }
        }
        if (matchedSkillPath) {
          category = "skill";
          badge = matchedSkillPath;
          recordSkillUsage(skillMap, matchedSkillPath, "skill_file", itemUpdatedMs);
        } else {
          const t3ToolId = resolveT3McpToolId(item.toolName);
          const t3Def = resolveT3McpToolDefinition(item.toolName, item.input);
          if (t3Def) {
            category =
              t3Def.summaryAction === "delegate" ||
              t3Def.summaryAction === "task-status" ||
              t3Def.summaryAction === "task-cancel"
                ? "agent"
                : "mcp";
            toolName = t3ToolId ?? toolName;
            badge = "t3-code";
          } else {
            const externalMcp = parseExternalMcpTool(item.toolName);
            if (externalMcp) {
              category = "mcp";
              badge = externalMcp.server;
            } else if (short === "run_command" || short === "bash" || short === "exec") {
              category = "command";
              if (typeof item.input === "object" && item.input !== null) {
                const record = item.input as Record<string, unknown>;
                const cmdText =
                  typeof record.CommandLine === "string"
                    ? record.CommandLine
                    : typeof record.command === "string"
                      ? record.command
                      : null;
                const cmdSkills = extractSkillNamesFromCommand(cmdText);
                for (const skillName of cmdSkills) {
                  recordSkillUsage(skillMap, skillName, "skill_file", itemUpdatedMs);
                }
                if (cmdSkills[0]) {
                  badge = cmdSkills[0];
                }
              }
            } else if (
              isReadTool ||
              short === "write_file" ||
              short === "edit_file" ||
              short === "write" ||
              short === "edit" ||
              short === "replace_file_content"
            ) {
              category = "file";
            } else if (
              short === "grep_search" ||
              short === "search_web" ||
              short === "web_search" ||
              short === "find_by_name" ||
              short === "list_dir"
            ) {
              category = "search";
            } else if (
              short === "delegate_task" ||
              short === "invoke_subagent" ||
              short === "spawn_agent" ||
              short === "send_message"
            ) {
              category = "agent";
            }
          }
        }
      }
      const outputPreview =
        formatStructuredPreview(item.output) ??
        (item.outputOmitted ? resolve(msg("Output available in thread")) : null);
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category,
        kind,
        label,
        toolName,
        badge,
        detail,
        inputPreview: formatStructuredPreview(item.input),
        outputPreview,
        status,
      };
    }
    case "command_execution": {
      const cmdSkills = extractSkillNamesFromCommand(item.input);
      for (const skillName of cmdSkills) {
        recordSkillUsage(skillMap, skillName, "skill_file", itemUpdatedMs);
      }
      const exitBadge =
        typeof item.exitCode === "number" && item.exitCode !== 0
          ? resolve(msg("exit {code}", { code: item.exitCode }))
          : (cmdSkills[0] ?? null);
      const outputPreview =
        formatStructuredPreview(item.output) ??
        (item.outputOmitted ? resolve(msg("Output available in thread")) : null);
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category: "command",
        kind,
        label,
        toolName: "shell",
        badge: exitBadge,
        detail,
        inputPreview: formatStructuredPreview(item.input),
        outputPreview,
        status,
      };
    }
    case "file_change": {
      const adds = item.additions ?? 0;
      const dels = item.deletions ?? 0;
      const badge =
        adds > 0 || dels > 0 ? `+${adds} -${dels}` : extractSkillNameFromPath(item.fileName);
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category: "file",
        kind,
        label,
        toolName: "file_change",
        badge,
        detail,
        inputPreview: formatStructuredPreview(item.fileName, 400),
        outputPreview: formatStructuredPreview(
          item.diffStr ?? (item.changes ? item.changes.map((c) => c.path).join("\n") : null),
        ),
        status,
      };
    }
    case "file_search":
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category: "search",
        kind,
        label,
        toolName: "file_search",
        badge: item.results ? String(item.results.length) : null,
        detail,
        inputPreview: formatStructuredPreview(item.pattern, 300),
        outputPreview:
          item.results && item.results.length > 0
            ? formatStructuredPreview(
                item.results
                  .slice(0, 8)
                  .map((r) => (r.line ? `${r.fileName}:${r.line}` : r.fileName))
                  .join("\n"),
              )
            : null,
        status,
      };
    case "web_search":
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category: "search",
        kind,
        label,
        toolName: "web_search",
        badge: item.results ? String(item.results.length) : null,
        detail,
        inputPreview: formatStructuredPreview(item.patterns?.join("\n"), 400),
        outputPreview:
          item.results && item.results.length > 0
            ? formatStructuredPreview(
                item.results
                  .slice(0, 5)
                  .map((r) => [r.title, r.url].filter(Boolean).join("\n"))
                  .filter(Boolean)
                  .join("\n\n"),
              )
            : null,
        status,
      };
    case "subagent": {
      for (const skillName of extractHyphenatedSkillMentions(item.prompt)) {
        recordSkillUsage(skillMap, skillName, "mention", itemUpdatedMs);
      }
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category: "agent",
        kind,
        label,
        toolName: "subagent",
        badge: formatProviderName(item.providerInstanceId, item.driver, resolve),
        detail,
        inputPreview: formatStructuredPreview(item.prompt, 500),
        outputPreview: formatStructuredPreview(item.result ?? item.progress, 500),
        status,
      };
    }
    case "handoff":
      return {
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        durationMs,
        category: "agent",
        kind,
        label,
        toolName: "handoff",
        badge: formatProviderName(item.toProviderInstanceId, undefined, resolve),
        detail,
        inputPreview: formatStructuredPreview(item.strategy, 200),
        outputPreview: formatStructuredPreview(item.summary, 600),
        status,
      };
    default:
      return null;
  }
}

function isRunActiveStatus(
  status: OrchestrationV2ThreadProjection["runs"][number]["status"],
): boolean {
  return (
    status === "preparing" || status === "starting" || status === "running" || status === "waiting"
  );
}

function resolveRunModelAndEffort(
  projection: OrchestrationV2ThreadProjection,
  fallbackSelection: ModelSelection | null | undefined,
  resolve: MessageResolver,
): { readonly modelName: string | null; readonly effortLabel: string | null } {
  const runs = projection.runs ?? [];
  const providerTurns = projection.providerTurns ?? [];
  const providerThreads = projection.providerThreads ?? [];

  let chosenRun: OrchestrationV2ThreadProjection["runs"][number] | undefined;
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const run = runs[index];
    if (run && isRunActiveStatus(run.status)) {
      chosenRun = run;
      break;
    }
  }
  if (!chosenRun) {
    for (let index = runs.length - 1; index >= 0; index -= 1) {
      const run = runs[index];
      if (run && run.status !== "queued") {
        chosenRun = run;
        break;
      }
    }
  }
  if (!chosenRun && runs.length > 0) {
    chosenRun = runs[runs.length - 1];
  }

  let turnModel: string | null = null;
  if (chosenRun?.activeAttemptId) {
    for (let index = providerTurns.length - 1; index >= 0; index -= 1) {
      const turn = providerTurns[index];
      if (turn?.runAttemptId === chosenRun.activeAttemptId && turn.model?.trim()) {
        turnModel = turn.model.trim();
        break;
      }
    }
  }
  if (!turnModel && chosenRun?.providerThreadId) {
    const providerThread = providerThreads.find((pt) => pt.id === chosenRun.providerThreadId);
    const nativeModel = providerThread?.nativeMetadata?.modelSelection?.model;
    if (nativeModel?.trim()) {
      turnModel = nativeModel.trim();
    }
  }
  if (!turnModel) {
    for (let index = providerTurns.length - 1; index >= 0; index -= 1) {
      const turn = providerTurns[index];
      if (turn?.model?.trim()) {
        turnModel = turn.model.trim();
        break;
      }
    }
  }

  const selection = chosenRun?.modelSelection ?? fallbackSelection ?? null;
  const modelName = turnModel ?? selection?.model ?? null;
  const effortLabel =
    formatEffortLabel(selection?.options, resolve) ??
    formatEffortLabel(fallbackSelection?.options, resolve);
  return { modelName, effortLabel };
}

function extractProjectionTelemetry(
  projection: OrchestrationV2ThreadProjection,
  options: {
    readonly nodeIdFilter: string | null;
    readonly excludeNodeIds?: ReadonlySet<string> | undefined;
    readonly nodeStatus: LiveFlowStatus;
    readonly nowMs: number;
    readonly resolve: MessageResolver;
  },
): ProjectionTelemetry {
  let bestUrgent: { readonly timestampMs: number; readonly action: LiveFlowAction } | null = null;
  let bestActive: { readonly timestampMs: number; readonly action: LiveFlowAction } | null = null;
  let latestFallback: { readonly timestampMs: number; readonly action: LiveFlowAction } | null =
    null;
  let failedMessage: string | null = null;
  const recentSteps: LiveFlowStep[] = [];
  const toolCalls: LiveFlowToolCall[] = [];
  const skillMap = new Map<string, MutableSkillUsage>();
  const rows = projection.visibleTurnItems ?? [];

  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (!row) continue;
    const item = row.item;
    if (options.nodeIdFilter !== null && String(item.nodeId) !== options.nodeIdFilter) {
      continue;
    }
    if (
      options.nodeIdFilter === null &&
      options.excludeNodeIds !== undefined &&
      options.excludeNodeIds.has(String(item.nodeId))
    ) {
      continue;
    }

    const itemUpdatedMs = toEpochMs(item.updatedAt ?? item.startedAt, options.nowMs);

    if (item.type === "user_message") {
      for (const record of item.context?.records ?? []) {
        if (record.kind === "skill" && "name" in record && typeof record.name === "string") {
          recordSkillUsage(skillMap, record.name, "context", itemUpdatedMs);
        }
      }
      for (const mention of extractHyphenatedSkillMentions(item.text)) {
        recordSkillUsage(skillMap, mention, "mention", itemUpdatedMs);
      }
      continue;
    }

    const summarized = summarizeTurnItemForAction(item, options.resolve);
    if (!summarized) continue;

    const active = isTurnItemActive(item.status);
    const action: LiveFlowAction = { text: summarized.label, kind: summarized.kind };

    if (item.type === "error" && failedMessage === null) {
      failedMessage = summarized.detail ?? summarized.label;
    }

    if (
      active &&
      (item.type === "approval_request" || item.type === "user_input_request") &&
      (bestUrgent === null || itemUpdatedMs > bestUrgent.timestampMs)
    ) {
      bestUrgent = { timestampMs: itemUpdatedMs, action };
    }

    if (active && (bestActive === null || itemUpdatedMs > bestActive.timestampMs)) {
      bestActive = { timestampMs: itemUpdatedMs, action };
    }

    if (latestFallback === null || itemUpdatedMs > latestFallback.timestampMs) {
      latestFallback = { timestampMs: itemUpdatedMs, action };
    }

    if (summarized.isSignificantStep && recentSteps.length < MAX_RECENT_STEPS) {
      recentSteps.push({
        id: String(item.id),
        timestampMs: itemUpdatedMs,
        kind: summarized.kind,
        label: summarized.label,
        detail: summarized.detail,
        active,
        failed:
          item.status === "failed" ||
          item.type === "error" ||
          (item.type === "command_execution" && Boolean(item.outputIndicatesFailure)),
      });
    }

    const toolCall = buildToolCallFromItem({
      item,
      label: summarized.label,
      detail: summarized.detail,
      kind: summarized.kind,
      active,
      itemUpdatedMs,
      nowMs: options.nowMs,
      resolve: options.resolve,
      skillMap,
    });
    if (toolCall && toolCalls.length < MAX_TOOL_CALLS) {
      toolCalls.push(toolCall);
    }
  }

  let currentAction: LiveFlowAction | null = null;
  if (options.nodeStatus === "done") {
    currentAction = null;
  } else if (options.nodeStatus === "failed") {
    currentAction =
      failedMessage !== null
        ? { text: failedMessage, kind: "alert" }
        : (latestFallback?.action ?? null);
  } else {
    currentAction = bestUrgent?.action ?? bestActive?.action ?? latestFallback?.action ?? null;
  }

  return {
    currentAction,
    recentSteps,
    toolCalls,
    usedSkills: sortSkillUsages(skillMap),
    failedMessage,
  };
}

interface SubagentRunRef {
  readonly ownerThreadKey: string;
  readonly runId: string;
}

interface MutableNodeRecord {
  readonly key: string;
  readonly parentKey: string | null;
  node: LiveFlowNode;
  readonly children: MutableNodeRecord[];
  readonly subagentIds: Set<string>;
  readonly subagentRunRefs: SubagentRunRef[];
  readonly childRunActivityMs: number | null;
}

interface RootLatestRunScope {
  readonly rootKey: string;
  readonly hasBoundary: boolean;
  readonly runIds: ReadonlySet<string>;
  readonly referencedTaskIds: ReadonlySet<string>;
  readonly referencedSubagentIds: ReadonlySet<string>;
  readonly referencedThreadIds: ReadonlySet<string>;
  readonly turnStartMs: number | null;
}

function parseOptionalEpochMs(value: DateTime.Utc | string | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (DateTime.isDateTime(value)) {
    return DateTime.toEpochMillis(value);
  }
  return null;
}

function shellRunActivityMs(shell: EnvironmentThreadShell): number | null {
  const timestamps = [
    parseOptionalEpochMs(shell.latestRun?.startedAt),
    parseOptionalEpochMs(shell.latestRun?.requestedAt),
    parseOptionalEpochMs(shell.latestRun?.completedAt),
  ].filter((ts): ts is number => ts !== null);
  if (timestamps.length > 0) {
    return Math.max(...timestamps);
  }
  return parseOptionalEpochMs(shell.updatedAt) ?? parseOptionalEpochMs(shell.createdAt);
}

function projectionRunActivityMs(
  projection: OrchestrationV2ThreadProjection | undefined,
): number | null {
  if (!projection) return null;
  const runs = projection.runs ?? [];
  let latest: number | null = null;
  for (const run of runs) {
    if (run.status === "rolled_back") continue;
    for (const candidate of [
      parseOptionalEpochMs(run.workStartedAt),
      parseOptionalEpochMs(run.startedAt),
      parseOptionalEpochMs(run.requestedAt),
      parseOptionalEpochMs(run.completedAt),
    ]) {
      if (candidate !== null && (latest === null || candidate > latest)) {
        latest = candidate;
      }
    }
  }
  return latest;
}

function isRunStartedOrTerminal(run: OrchestrationV2ThreadProjection["runs"][number]): boolean {
  if (isRunActiveStatus(run.status)) return true;
  if (run.startedAt !== null && run.startedAt !== undefined) return true;
  return run.status !== "queued" && run.status !== "cancelled";
}

function resolveRootLatestRunScope(
  rootKey: string,
  rootShell: EnvironmentThreadShell | undefined,
  rootProjection: OrchestrationV2ThreadProjection | undefined,
): RootLatestRunScope {
  const emptyScope: RootLatestRunScope = {
    rootKey,
    hasBoundary: false,
    runIds: new Set(),
    referencedTaskIds: new Set(),
    referencedSubagentIds: new Set(),
    referencedThreadIds: new Set(),
    turnStartMs: null,
  };

  const rawRuns = rootProjection?.runs ?? [];
  if (rootProjection && rawRuns.length > 0) {
    const validRuns = rawRuns
      .map((run, index) => ({ run, ordinal: run.ordinal ?? index + 1 }))
      .filter(({ run }) => run.status !== "rolled_back");

    let anchorEntry: (typeof validRuns)[number] | null = null;
    for (const entry of validRuns) {
      if (
        isRunActiveStatus(entry.run.status) &&
        (anchorEntry === null || entry.ordinal > anchorEntry.ordinal)
      ) {
        anchorEntry = entry;
      }
    }
    if (anchorEntry === null) {
      for (const entry of validRuns) {
        if (
          isRunStartedOrTerminal(entry.run) &&
          (anchorEntry === null || entry.ordinal > anchorEntry.ordinal)
        ) {
          anchorEntry = entry;
        }
      }
    }

    if (anchorEntry !== null) {
      const runEntryById = new Map<string, (typeof validRuns)[number]>();
      for (const entry of validRuns) {
        runEntryById.set(String(entry.run.id), entry);
      }
      const messageById = new Map<string, OrchestrationV2ThreadProjection["messages"][number]>();
      for (const message of rootProjection.messages ?? []) {
        messageById.set(String(message.id), message);
      }

      let turnRoot = anchorEntry;
      const visited = new Set<string>([String(turnRoot.run.id)]);

      while (true) {
        const currentRun = turnRoot.run;
        const currentMsg = messageById.get(String(currentRun.userMessageId));

        const explicitParentRunId =
          currentRun.restartContinuationOfRunId ??
          currentRun.manualContinuationOfRunId ??
          currentRun.usageLimitContinuationOfRunId ??
          currentMsg?.delegatedCompletion?.parentRunId ??
          null;

        if (explicitParentRunId !== null) {
          const parentEntry = runEntryById.get(String(explicitParentRunId));
          if (parentEntry && !visited.has(String(parentEntry.run.id))) {
            visited.add(String(parentEntry.run.id));
            turnRoot = parentEntry;
            continue;
          }
        }

        const isAutomaticWake =
          currentMsg?.notification !== undefined || currentMsg?.idleCompaction !== undefined;
        if (isAutomaticWake) {
          let prevEntry: (typeof validRuns)[number] | null = null;
          for (const candidate of validRuns) {
            if (
              candidate.ordinal < turnRoot.ordinal &&
              isRunStartedOrTerminal(candidate.run) &&
              (prevEntry === null || candidate.ordinal > prevEntry.ordinal)
            ) {
              prevEntry = candidate;
            }
          }
          if (prevEntry && !visited.has(String(prevEntry.run.id))) {
            visited.add(String(prevEntry.run.id));
            turnRoot = prevEntry;
            continue;
          }
        }

        break;
      }

      const runIds = new Set<string>([String(turnRoot.run.id), String(anchorEntry.run.id)]);
      const referencedTaskIds = new Set<string>();
      const referencedSubagentIds = new Set<string>();
      const referencedThreadIds = new Set<string>();

      for (const entry of validRuns) {
        if (
          entry.ordinal >= turnRoot.ordinal &&
          entry.ordinal <= anchorEntry.ordinal &&
          isRunStartedOrTerminal(entry.run)
        ) {
          runIds.add(String(entry.run.id));
        }
      }

      for (const runId of runIds) {
        const entry = runEntryById.get(runId);
        if (!entry) continue;
        const msgRecord = messageById.get(String(entry.run.userMessageId));
        if (msgRecord?.delegatedCompletion) {
          for (const taskId of msgRecord.delegatedCompletion.taskIds) {
            referencedTaskIds.add(String(taskId));
          }
        }
      }

      for (const row of rootProjection.visibleTurnItems ?? []) {
        const item = row.item;
        if (item.runId === null || !runIds.has(String(item.runId))) continue;
        if (item.type === "subagent") {
          referencedSubagentIds.add(String(item.subagentId));
          if (item.childThreadId !== null) {
            referencedThreadIds.add(String(item.childThreadId));
          }
          if (item.remoteChild?.threadId) {
            referencedThreadIds.add(String(item.remoteChild.threadId));
          }
        } else if (item.type === "notification") {
          if ("childThreadId" in item.source && item.source.childThreadId !== undefined) {
            referencedThreadIds.add(String(item.source.childThreadId));
          }
          if ("taskIds" in item.source) {
            for (const taskId of item.source.taskIds) {
              referencedTaskIds.add(String(taskId));
            }
          }
        } else if (item.type === "user_message" && item.senderThreadId !== undefined) {
          referencedThreadIds.add(String(item.senderThreadId));
        }
      }

      const turnRootMsg = messageById.get(String(turnRoot.run.userMessageId));
      const turnStartMs =
        parseOptionalEpochMs(turnRoot.run.workStartedAt) ??
        parseOptionalEpochMs(turnRoot.run.startedAt) ??
        parseOptionalEpochMs(turnRoot.run.requestedAt) ??
        parseOptionalEpochMs(turnRootMsg?.createdAt) ??
        parseOptionalEpochMs(rootShell?.latestUserAuthoredMessageAt);

      return {
        rootKey,
        hasBoundary: true,
        runIds,
        referencedTaskIds,
        referencedSubagentIds,
        referencedThreadIds,
        turnStartMs,
      };
    }
  }

  const userAuthoredMs = parseOptionalEpochMs(rootShell?.latestUserAuthoredMessageAt);
  if (userAuthoredMs !== null) {
    return {
      ...emptyScope,
      hasBoundary: true,
      turnStartMs: userAuthoredMs,
    };
  }

  return emptyScope;
}

function evaluateRecordInLatestRun(
  record: MutableNodeRecord,
  rootScope: RootLatestRunScope,
): boolean {
  if (!rootScope.hasBoundary) return true;
  if (isFlowStatusActive(record.node.status)) return true;

  for (const subId of record.subagentIds) {
    if (rootScope.referencedTaskIds.has(subId) || rootScope.referencedSubagentIds.has(subId)) {
      return true;
    }
  }
  if (
    record.node.threadId !== null &&
    rootScope.referencedThreadIds.has(String(record.node.threadId))
  ) {
    return true;
  }

  const rootOwnedRunIds = record.subagentRunRefs
    .filter((ref) => ref.ownerThreadKey === rootScope.rootKey)
    .map((ref) => ref.runId);
  if (rootOwnedRunIds.length > 0) {
    if (rootOwnedRunIds.some((runId) => rootScope.runIds.has(runId))) {
      return true;
    }
    if (
      record.childRunActivityMs !== null &&
      rootScope.turnStartMs !== null &&
      record.childRunActivityMs > rootScope.turnStartMs
    ) {
      return true;
    }
    return false;
  }

  if (rootScope.turnStartMs !== null) {
    const activityMs =
      record.childRunActivityMs ??
      Math.max(record.node.startedAtMs, record.node.endedAtMs ?? 0, record.node.updatedAtMs);
    return activityMs >= rootScope.turnStartMs;
  }

  return true;
}

function filterActiveRunNode(node: LiveFlowNode): LiveFlowNode | null {
  if (!node.inLatestRun) return null;
  const filteredChildren = node.children
    .map(filterActiveRunNode)
    .filter((child): child is LiveFlowNode => child !== null);
  return {
    ...node,
    children: filteredChildren,
  };
}

export function filterActiveRunRoots(
  roots: ReadonlyArray<LiveFlowNode>,
): ReadonlyArray<LiveFlowNode> {
  return roots.map(filterActiveRunNode).filter((root): root is LiveFlowNode => root !== null);
}

function shellThreadMapKey(environmentId: EnvironmentId, threadId: ThreadId): string {
  return scopedThreadKey({ environmentId, threadId });
}

function collectEligibleThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  activeThreadRef: ScopedThreadRef | null,
): {
  readonly byKey: Map<string, EnvironmentThreadShell>;
  readonly eligible: ReadonlyArray<EnvironmentThreadShell>;
} {
  const byKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of threads) {
    if (shell.deletedAt !== null) continue;
    byKey.set(shellThreadMapKey(shell.environmentId, shell.id), shell);
  }

  const forceIncludedKeys = new Set<string>();
  if (activeThreadRef !== null) {
    let cursorKey: string | null = shellThreadMapKey(
      activeThreadRef.environmentId,
      activeThreadRef.threadId,
    );
    const guard = new Set<string>();
    while (cursorKey && !guard.has(cursorKey)) {
      guard.add(cursorKey);
      forceIncludedKeys.add(cursorKey);
      const current = byKey.get(cursorKey);
      if (!current) break;
      if (current.lineage.parentThreadId) {
        cursorKey = shellThreadMapKey(current.environmentId, current.lineage.parentThreadId);
      } else if (current.delegatedFrom) {
        cursorKey = shellThreadMapKey(
          current.delegatedFrom.environmentId,
          current.delegatedFrom.threadId,
        );
      } else {
        cursorKey = null;
      }
    }
  }

  const eligible = threads.filter((shell) => {
    if (shell.deletedAt !== null) return false;
    if (shell.archivedAt === null) return true;
    const key = shellThreadMapKey(shell.environmentId, shell.id);
    if (forceIncludedKeys.has(key)) return true;
    if (
      shell.lineage.parentThreadId &&
      forceIncludedKeys.has(shellThreadMapKey(shell.environmentId, shell.lineage.parentThreadId))
    ) {
      return true;
    }
    return (
      shell.delegatedFrom != null &&
      forceIncludedKeys.has(
        shellThreadMapKey(shell.delegatedFrom.environmentId, shell.delegatedFrom.threadId),
      )
    );
  });

  return { byKey, eligible };
}

function resolveParentKey(
  shell: EnvironmentThreadShell,
  filteredByKey: ReadonlyMap<string, EnvironmentThreadShell>,
): string | null {
  if (
    shell.lineage.parentThreadId &&
    (shell.lineage.relationshipToParent === "subagent" || shell.lineage.sideChat === true)
  ) {
    const candidate = shellThreadMapKey(shell.environmentId, shell.lineage.parentThreadId);
    if (
      candidate !== shellThreadMapKey(shell.environmentId, shell.id) &&
      filteredByKey.has(candidate)
    ) {
      return candidate;
    }
  }
  if (shell.delegatedFrom) {
    const candidate = shellThreadMapKey(
      shell.delegatedFrom.environmentId,
      shell.delegatedFrom.threadId,
    );
    if (
      candidate !== shellThreadMapKey(shell.environmentId, shell.id) &&
      filteredByKey.has(candidate)
    ) {
      return candidate;
    }
  }
  return null;
}

function selectProjectScopedThreads(
  byKey: ReadonlyMap<string, EnvironmentThreadShell>,
  eligible: ReadonlyArray<EnvironmentThreadShell>,
  selectedProjectId: ProjectId | null,
): ReadonlyArray<EnvironmentThreadShell> {
  if (selectedProjectId === null) {
    return eligible;
  }
  const eligibleByKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of eligible) {
    eligibleByKey.set(shellThreadMapKey(shell.environmentId, shell.id), shell);
  }
  const childrenByParentKey = new Map<string, EnvironmentThreadShell[]>();
  for (const shell of eligible) {
    const parentKey = resolveParentKey(shell, eligibleByKey) ?? resolveParentKey(shell, byKey);
    if (parentKey) {
      const list = childrenByParentKey.get(parentKey) ?? [];
      list.push(shell);
      childrenByParentKey.set(parentKey, list);
    }
  }
  const included = new Set<string>();
  const queue: EnvironmentThreadShell[] = [];
  for (const shell of eligible) {
    if (shell.projectId === selectedProjectId) {
      const key = shellThreadMapKey(shell.environmentId, shell.id);
      if (!included.has(key)) {
        included.add(key);
        queue.push(shell);
      }
    }
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentKey = shellThreadMapKey(current.environmentId, current.id);
    for (const child of childrenByParentKey.get(currentKey) ?? []) {
      const childKey = shellThreadMapKey(child.environmentId, child.id);
      if (!included.has(childKey)) {
        included.add(childKey);
        queue.push(child);
      }
    }
  }
  return eligible.filter((shell) => included.has(shellThreadMapKey(shell.environmentId, shell.id)));
}

function buildSyntheticSubagentNode(input: {
  readonly key: string;
  readonly subagent: OrchestrationV2Subagent;
  readonly parentEnvironmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly parentProjection: OrchestrationV2ThreadProjection;
  readonly childProjection: OrchestrationV2ThreadProjection | undefined;
  readonly nowMs: number;
  readonly resolve: MessageResolver;
}): LiveFlowNode {
  const { subagent, childProjection, parentProjection, nowMs, resolve } = input;
  const subStatus = deriveSubagentStatus(subagent.status);
  const subActive = isFlowStatusActive(subStatus);
  const telemetry = childProjection
    ? extractProjectionTelemetry(childProjection, {
        nodeIdFilter: null,
        nodeStatus: subStatus,
        nowMs,
        resolve,
      })
    : extractProjectionTelemetry(parentProjection, {
        nodeIdFilter: String(subagent.id),
        nodeStatus: subStatus,
        nowMs,
        resolve,
      });

  const progressText = subActive ? truncateLine(stripMarkdown(subagent.progress), 72) : null;
  const fallbackAction: LiveFlowAction | null = subActive
    ? {
        text:
          progressText ??
          (subStatus === "waiting" ? resolve(msg("Waiting")) : resolve(msg("Running subagent"))),
        kind: subStatus === "waiting" ? "wait" : "run",
      }
    : subStatus === "failed"
      ? {
          text: cleanDisplaySummary(subagent.result, 72) ?? resolve(msg("Subagent failed")),
          kind: "alert",
        }
      : null;

  const currentAction = telemetry.currentAction ?? fallbackAction;
  const subStartedAtMs = toEpochMs(subagent.startedAt ?? subagent.updatedAt, nowMs);
  const subUpdatedAtMs = toEpochMs(subagent.updatedAt, subStartedAtMs);
  const resolvedChild = childProjection
    ? resolveRunModelAndEffort(childProjection, subagent.modelSelection, resolve)
    : null;
  const modelName =
    resolvedChild?.modelName ??
    subagent.executedModel ??
    subagent.model ??
    subagent.modelSelection?.model;
  const effortLabel =
    resolvedChild?.effortLabel ?? formatEffortLabel(subagent.modelSelection?.options, resolve);
  const effectiveThreadId = subagent.remoteChild?.threadId ?? subagent.childThreadId;
  const effectiveEnvironmentId = subagent.remoteChild
    ? subagent.remoteChild.environmentId
    : subagent.childThreadId
      ? input.parentEnvironmentId
      : null;

  const usedSkills = mergeSkillUsageLists(
    telemetry.usedSkills,
    extractMentionSkillsList(subagent.prompt, subUpdatedAtMs),
  );

  return {
    id: input.key,
    threadId: effectiveThreadId,
    environmentId: effectiveEnvironmentId,
    projectId: input.projectId,
    title:
      truncateLine(subagent.title, 72) ??
      cleanDisplaySummary(subagent.prompt, 72) ??
      resolve(msg("Subagent task")),
    role: "subagent",
    providerLabel: formatProviderName(subagent.providerInstanceId, subagent.driver, resolve),
    modelLabel: formatShortModelName(modelName, resolve),
    effortLabel,
    agentBadgeLabel: null,
    status: subStatus,
    inLatestRun: true,
    activityLine: subActive ? (currentAction?.text ?? null) : null,
    currentAction: subStatus === "done" ? null : currentAction,
    recentSteps: telemetry.recentSteps,
    toolCalls: telemetry.toolCalls,
    usedSkills,
    communications: [],
    startedAtMs: subStartedAtMs,
    endedAtMs: subActive
      ? null
      : toEpochMs(subagent.completedAt ?? subagent.updatedAt, subUpdatedAtMs),
    updatedAtMs: subUpdatedAtMs,
    prompt: cleanDisplaySummary(subagent.prompt, 280),
    resultSummary: cleanDisplaySummary(subagent.result, 280),
    branch: childProjection?.thread.branch ?? null,
    children: [],
  };
}

function enrichNodeFromSubagent(
  node: LiveFlowNode,
  subagent: OrchestrationV2Subagent,
  nowMs: number,
  resolve: MessageResolver,
): LiveFlowNode {
  const subagentStatus = deriveSubagentStatus(subagent.status);
  const subagentActive = isFlowStatusActive(subagentStatus);
  const nextStatus =
    isFlowStatusActive(node.status) || node.status === "failed" ? node.status : subagentStatus;
  const progressLine = subagentActive ? truncateLine(stripMarkdown(subagent.progress), 72) : null;
  const currentAction =
    nextStatus === "done"
      ? null
      : (node.currentAction ??
        (progressLine ? { text: progressLine, kind: "run" as const } : null));
  const modelName = subagent.executedModel ?? subagent.model ?? subagent.modelSelection?.model;
  const effortLabel =
    formatEffortLabel(subagent.modelSelection?.options, resolve) ?? node.effortLabel;
  const nextUpdatedAtMs = Math.max(
    node.updatedAtMs,
    toEpochMs(subagent.updatedAt, node.updatedAtMs),
  );
  return {
    ...node,
    status: nextStatus,
    modelLabel: modelName ? formatShortModelName(modelName, resolve) : node.modelLabel,
    effortLabel,
    providerLabel: formatProviderName(subagent.providerInstanceId, subagent.driver, resolve),
    activityLine: isFlowStatusActive(nextStatus)
      ? (currentAction?.text ?? node.activityLine)
      : null,
    currentAction,
    usedSkills: mergeSkillUsageLists(
      node.usedSkills,
      extractMentionSkillsList(subagent.prompt, nextUpdatedAtMs),
    ),
    prompt: cleanDisplaySummary(subagent.prompt, 280) ?? node.prompt,
    resultSummary: cleanDisplaySummary(subagent.result, 280) ?? node.resultSummary,
    startedAtMs: toEpochMs(subagent.startedAt, node.startedAtMs),
    endedAtMs: isFlowStatusActive(nextStatus)
      ? null
      : subagent.completedAt
        ? toEpochMs(subagent.completedAt, nowMs)
        : node.endedAtMs,
    updatedAtMs: nextUpdatedAtMs,
  };
}

function computeSubtreeInLatestRun(
  record: MutableNodeRecord,
  rootScope: RootLatestRunScope,
  memo: Map<string, boolean>,
  visiting: Set<string>,
): boolean {
  const cached = memo.get(record.key);
  if (cached !== undefined) return cached;
  if (visiting.has(record.key)) return false;
  visiting.add(record.key);

  let active = evaluateRecordInLatestRun(record, rootScope);
  if (!active) {
    for (const child of record.children) {
      if (computeSubtreeInLatestRun(child, rootScope, memo, visiting)) {
        active = true;
        break;
      }
    }
  }
  memo.set(record.key, active);
  return active;
}

function finalizeNode(
  record: MutableNodeRecord,
  role: "orchestrator" | "subagent",
  visited: Set<string>,
  resolve: MessageResolver,
  rootScope: RootLatestRunScope,
  inLatestRunMemo: Map<string, boolean>,
  badgeIndex: number | null = null,
): LiveFlowNode {
  const agentBadgeLabel =
    role === "subagent" && badgeIndex !== null
      ? resolve(msg("Agent {index}", { index: String(badgeIndex).padStart(2, "0") }))
      : null;

  if (visited.has(record.key)) {
    return {
      ...record.node,
      role,
      agentBadgeLabel,
      inLatestRun:
        role === "orchestrator" ||
        computeSubtreeInLatestRun(record, rootScope, inLatestRunMemo, new Set()),
      children: [],
    };
  }
  visited.add(record.key);

  const sortedChildren = [...record.children].sort((left, right) => {
    const leftInRun = computeSubtreeInLatestRun(left, rootScope, inLatestRunMemo, new Set())
      ? 1
      : 0;
    const rightInRun = computeSubtreeInLatestRun(right, rootScope, inLatestRunMemo, new Set())
      ? 1
      : 0;
    if (leftInRun !== rightInRun) {
      return rightInRun - leftInRun;
    }
    if (left.node.startedAtMs !== right.node.startedAtMs) {
      return left.node.startedAtMs - right.node.startedAtMs;
    }
    return left.node.title.localeCompare(right.node.title);
  });
  const finalizedChildren = sortedChildren.map((child, idx) =>
    finalizeNode(child, "subagent", visited, resolve, rootScope, inLatestRunMemo, idx + 1),
  );

  const inLatestRun =
    role === "orchestrator" ||
    evaluateRecordInLatestRun(record, rootScope) ||
    finalizedChildren.some((child) => child.inLatestRun);

  // If this node is waiting on active children, show a crystal-clear waiting action.
  let nextAction = inLatestRun ? record.node.currentAction : null;
  let nextActivityLine = inLatestRun ? record.node.activityLine : null;
  if (inLatestRun && record.node.status === "waiting" && finalizedChildren.length > 0) {
    const activeChildren = finalizedChildren.filter((child) => isFlowStatusActive(child.status));
    if (activeChildren.length === 1 && activeChildren[0]) {
      const waitText = resolve(
        msg("Waiting on {title}", { title: truncateLine(activeChildren[0].title, 42) ?? "" }),
      );
      nextAction = { text: waitText, kind: "wait" };
      nextActivityLine = waitText;
    } else if (activeChildren.length > 1) {
      const waitText = resolve(msg("Waiting on {count} workers", { count: activeChildren.length }));
      nextAction = { text: waitText, kind: "wait" };
      nextActivityLine = waitText;
    }
  }

  return {
    ...record.node,
    role,
    agentBadgeLabel,
    inLatestRun,
    currentAction: nextAction,
    activityLine: nextActivityLine,
    children: finalizedChildren,
  };
}

function containsThread(node: LiveFlowNode, targetKey: string | null): boolean {
  if (!targetKey) return false;
  if (
    node.environmentId !== null &&
    node.threadId !== null &&
    shellThreadMapKey(node.environmentId, node.threadId) === targetKey
  ) {
    return true;
  }
  return node.children.some((child) => containsThread(child, targetKey));
}

function maxTreeUpdatedAt(node: LiveFlowNode): number {
  let latest = node.updatedAtMs;
  for (const child of node.children) {
    latest = Math.max(latest, maxTreeUpdatedAt(child));
  }
  return latest;
}

function collectTreeNodes(node: LiveFlowNode, out: LiveFlowNode[] = []): LiveFlowNode[] {
  out.push(node);
  for (const child of node.children) {
    collectTreeNodes(child, out);
  }
  return out;
}

function countTreeCounts(nodes: ReadonlyArray<LiveFlowNode>): {
  readonly workingCount: number;
  readonly waitingCount: number;
  readonly needsYouCount: number;
  readonly idleCount: number;
  readonly failedCount: number;
  readonly inactiveCount: number;
  readonly activeRunCount: number;
  readonly activeModels: ReadonlyArray<string>;
  readonly currentRunModels: ReadonlyArray<string>;
  readonly inactiveModels: ReadonlyArray<string>;
  readonly allModels: ReadonlyArray<string>;
} {
  let workingCount = 0;
  let waitingCount = 0;
  let needsYouCount = 0;
  let idleCount = 0;
  let failedCount = 0;
  let inactiveCount = 0;
  let activeRunCount = 0;
  const activeModels = new Set<string>();
  const currentRunModels = new Set<string>();
  const allModels = new Set<string>();

  for (const node of nodes) {
    allModels.add(node.modelLabel);
    if (!node.inLatestRun) {
      inactiveCount += 1;
      continue;
    }
    activeRunCount += 1;
    currentRunModels.add(node.modelLabel);
    switch (node.status) {
      case "working":
        workingCount += 1;
        activeModels.add(node.modelLabel);
        break;
      case "waiting":
        waitingCount += 1;
        break;
      case "needs_you":
        needsYouCount += 1;
        activeModels.add(node.modelLabel);
        break;
      case "failed":
        failedCount += 1;
        break;
      case "done":
        idleCount += 1;
        break;
    }
  }

  const inactiveModels = [...allModels].filter((model) => !currentRunModels.has(model));

  return {
    workingCount,
    waitingCount,
    needsYouCount,
    idleCount,
    failedCount,
    inactiveCount,
    activeRunCount,
    activeModels: [...activeModels],
    currentRunModels: [...currentRunModels],
    inactiveModels,
    allModels: [...allModels],
  };
}

function buildWorkflowEdges(input: {
  readonly root: LiveFlowNode;
  readonly projectionsByThreadKey: ReadonlyMap<string, OrchestrationV2ThreadProjection>;
  readonly resolve: MessageResolver;
}): ReadonlyArray<LiveFlowEdge> {
  const { root, projectionsByThreadKey, resolve } = input;
  const allNodes = collectTreeNodes(root);
  const nodeByThreadKey = new Map<string, LiveFlowNode>();
  for (const node of allNodes) {
    if (node.environmentId && node.threadId) {
      nodeByThreadKey.set(shellThreadMapKey(node.environmentId, node.threadId), node);
    }
  }

  const edges: LiveFlowEdge[] = [];
  const edgeIds = new Set<string>();
  const pushEdge = (edge: LiveFlowEdge) => {
    if (edgeIds.has(edge.id)) return;
    edgeIds.add(edge.id);
    edges.push(edge);
  };

  // Index context transfers (`subagent_spawn` / `subagent_result`) from loaded projections.
  const spawnTransfers = new Map<
    string,
    { readonly createdAtMs: number; readonly active: boolean }
  >();
  const resultTransfers = new Map<
    string,
    { readonly createdAtMs: number; readonly active: boolean; readonly failed: boolean }
  >();

  for (const node of allNodes) {
    if (!node.environmentId || !node.threadId) continue;
    const projection = projectionsByThreadKey.get(
      shellThreadMapKey(node.environmentId, node.threadId),
    );
    if (!projection) continue;

    for (const transfer of projection.contextTransfers) {
      const sourceNode = nodeByThreadKey.get(
        shellThreadMapKey(node.environmentId, transfer.sourceThreadId),
      );
      const targetNode = nodeByThreadKey.get(
        shellThreadMapKey(node.environmentId, transfer.targetThreadId),
      );
      if (!sourceNode || !targetNode) continue;
      const pairKey = `${sourceNode.id}->${targetNode.id}`;
      const ts = toEpochMs(transfer.updatedAt ?? transfer.createdAt, node.updatedAtMs);
      if (transfer.type === "subagent_spawn") {
        spawnTransfers.set(pairKey, {
          createdAtMs: ts,
          active: transfer.status === "pending",
        });
      } else if (transfer.type === "subagent_result") {
        resultTransfers.set(pairKey, {
          createdAtMs: ts,
          active: transfer.status === "pending",
          failed: transfer.status === "failed",
        });
      }
    }
  }

  const walkParentChild = (parent: LiveFlowNode) => {
    for (const child of parent.children) {
      const childActive = isFlowStatusActive(child.status);
      const spawnInfo = spawnTransfers.get(`${parent.id}->${child.id}`);
      pushEdge({
        id: `del:${parent.id}->${child.id}`,
        kind: "delegation",
        sourceId: parent.id,
        targetId: child.id,
        label: childActive ? resolve(msg("Delegated")) : resolve(msg("Task")),
        detail: child.prompt,
        active: child.inLatestRun && (childActive || (spawnInfo?.active ?? false)),
        failed: false,
        timestampMs: spawnInfo?.createdAtMs ?? child.startedAtMs,
      });

      const resultInfo = resultTransfers.get(`${child.id}->${parent.id}`);
      const hasReturnedResult =
        resultInfo !== undefined ||
        child.resultSummary !== null ||
        child.status === "done" ||
        child.status === "failed";
      if (hasReturnedResult) {
        const isFailed = child.status === "failed" || (resultInfo?.failed ?? false);
        pushEdge({
          id: `res:${child.id}->${parent.id}`,
          kind: "result",
          sourceId: child.id,
          targetId: parent.id,
          label: isFailed
            ? resolve(msg("Failed"))
            : resultInfo?.active
              ? resolve(msg("Returning"))
              : resolve(msg("Result")),
          detail: child.resultSummary,
          active: resultInfo?.active ?? false,
          failed: isFailed,
          timestampMs: resultInfo?.createdAtMs ?? child.endedAtMs ?? child.updatedAtMs,
        });
      }

      walkParentChild(child);
    }
  };

  walkParentChild(root);

  // Add explicit agent-to-agent messages from loaded projections.
  for (const receiver of allNodes) {
    if (!receiver.environmentId || !receiver.threadId) continue;
    const projection = projectionsByThreadKey.get(
      shellThreadMapKey(receiver.environmentId, receiver.threadId),
    );
    if (!projection) continue;

    for (const row of projection.visibleTurnItems) {
      if (row.item.type !== "user_message" || row.item.senderThreadId == null) continue;
      const sender = nodeByThreadKey.get(
        shellThreadMapKey(receiver.environmentId, row.item.senderThreadId),
      );
      if (!sender || sender.id === receiver.id) continue;
      const alreadyPrimaryDelegation = edgeIds.has(`del:${sender.id}->${receiver.id}`);
      if (alreadyPrimaryDelegation && sender.id === root.id) continue;
      pushEdge({
        id: `msg:${sender.id}->${receiver.id}:${row.item.id}`,
        kind: "message",
        sourceId: sender.id,
        targetId: receiver.id,
        label: resolve(msg("Message")),
        detail: truncateLine(row.item.text, 200),
        active: false,
        failed: false,
        timestampMs: toEpochMs(row.item.updatedAt ?? row.item.startedAt, receiver.updatedAtMs),
      });
    }
  }

  return edges;
}

function attachCommunicationsNode(
  node: LiveFlowNode,
  outgoingBySource: ReadonlyMap<string, ReadonlyArray<LiveFlowEdge>>,
  incomingByTarget: ReadonlyMap<string, ReadonlyArray<LiveFlowEdge>>,
  nodeById: ReadonlyMap<string, LiveFlowNode>,
): LiveFlowNode {
  const communications: LiveFlowCommunication[] = [];
  for (const edge of outgoingBySource.get(node.id) ?? []) {
    const peer = nodeById.get(edge.targetId);
    if (peer) {
      communications.push({
        id: `${edge.id}:out`,
        direction: "outgoing",
        kind: edge.kind,
        peerNodeId: peer.id,
        peerTitle: peer.title,
        label: edge.label,
        detail: edge.detail,
        timestampMs: edge.timestampMs,
      });
    }
  }
  for (const edge of incomingByTarget.get(node.id) ?? []) {
    const peer = nodeById.get(edge.sourceId);
    if (peer) {
      communications.push({
        id: `${edge.id}:in`,
        direction: "incoming",
        kind: edge.kind,
        peerNodeId: peer.id,
        peerTitle: peer.title,
        label: edge.label,
        detail: edge.detail,
        timestampMs: edge.timestampMs,
      });
    }
  }
  communications.sort((left, right) => right.timestampMs - left.timestampMs);

  return {
    ...node,
    communications,
    children: node.children.map((child) =>
      attachCommunicationsNode(child, outgoingBySource, incomingByTarget, nodeById),
    ),
  };
}

function attachCommunicationsToTree(
  node: LiveFlowNode,
  edges: ReadonlyArray<LiveFlowEdge>,
  nodeById: ReadonlyMap<string, LiveFlowNode>,
): LiveFlowNode {
  const outgoingBySource = new Map<string, LiveFlowEdge[]>();
  const incomingByTarget = new Map<string, LiveFlowEdge[]>();
  for (const edge of edges) {
    const outList = outgoingBySource.get(edge.sourceId);
    if (outList) {
      outList.push(edge);
    } else {
      outgoingBySource.set(edge.sourceId, [edge]);
    }
    const inList = incomingByTarget.get(edge.targetId);
    if (inList) {
      inList.push(edge);
    } else {
      incomingByTarget.set(edge.targetId, [edge]);
    }
  }
  return attachCommunicationsNode(node, outgoingBySource, incomingByTarget, nodeById);
}

function finalizeWorkflow(input: {
  readonly rawRoot: LiveFlowNode;
  readonly projectionsByThreadKey: ReadonlyMap<string, OrchestrationV2ThreadProjection>;
  readonly resolve: MessageResolver;
}): LiveFlowWorkflow {
  const edges = buildWorkflowEdges({
    root: input.rawRoot,
    projectionsByThreadKey: input.projectionsByThreadKey,
    resolve: input.resolve,
  });

  const rawNodes = collectTreeNodes(input.rawRoot);
  const nodeById = new Map<string, LiveFlowNode>();
  for (const node of rawNodes) {
    nodeById.set(node.id, node);
  }

  const root = attachCommunicationsToTree(input.rawRoot, edges, nodeById);
  const allNodes = collectTreeNodes(root);
  const counts = countTreeCounts(allNodes);
  const isActive = counts.workingCount + counts.waitingCount + counts.needsYouCount > 0;
  const hasAttention = counts.needsYouCount > 0;
  const rootThreadRef =
    root.environmentId && root.threadId ? scopeThreadRef(root.environmentId, root.threadId) : null;

  return {
    id: root.id,
    title: root.title,
    projectId: root.projectId,
    rootThreadRef,
    root,
    edges,
    agentCount: allNodes.length,
    activeRunAgentCount: counts.activeRunCount,
    workingCount: counts.workingCount,
    waitingCount: counts.waitingCount,
    needsYouCount: counts.needsYouCount,
    idleCount: counts.idleCount,
    failedCount: counts.failedCount,
    inactiveCount: counts.inactiveCount,
    isActive,
    hasAttention,
    activeModels: counts.activeModels,
    currentRunModels: counts.currentRunModels,
    inactiveModels: counts.inactiveModels,
    allModels: counts.allModels,
    updatedAtMs: maxTreeUpdatedAt(root),
  };
}

function resolveSelectedFlowId(input: {
  readonly workflows: ReadonlyArray<LiveFlowWorkflow>;
  readonly activeThreadKey: string | null;
  readonly requestedFlowId: "auto" | "all-active" | string;
}): "all-active" | string | null {
  const { workflows, activeThreadKey, requestedFlowId } = input;
  if (workflows.length === 0) return null;

  const activeWorkflows = workflows.filter((workflow) => workflow.isActive);
  if (requestedFlowId === "all-active") {
    if (activeWorkflows.length > 0) return "all-active";
  } else if (
    requestedFlowId !== "auto" &&
    workflows.some((workflow) => workflow.id === requestedFlowId)
  ) {
    return requestedFlowId;
  }

  if (activeWorkflows.length > 1) {
    return "all-active";
  }
  if (activeThreadKey) {
    const activeMatch = workflows.find((workflow) =>
      containsThread(workflow.root, activeThreadKey),
    );
    if (activeMatch) {
      return activeMatch.id;
    }
  }
  if (activeWorkflows.length === 1 && activeWorkflows[0]) {
    return activeWorkflows[0].id;
  }
  const multiAgent = workflows.find((workflow) => workflow.agentCount > 1);
  if (multiAgent) {
    return multiAgent.id;
  }
  return workflows[0]?.id ?? null;
}

export function resolveTargetFlowThreadRefs(input: TargetFlowRefsInput): TargetFlowRefsResult {
  const maxSecondary = input.maxSecondaryRefs ?? 6;
  const { byKey, eligible } = collectEligibleThreads(input.threads, input.activeThreadRef);
  const filtered = selectProjectScopedThreads(byKey, eligible, input.selectedProjectId);
  if (filtered.length === 0) {
    return { primaryRootRef: null, secondaryRefs: [] };
  }

  const filteredByKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of filtered) {
    filteredByKey.set(shellThreadMapKey(shell.environmentId, shell.id), shell);
  }

  const childrenByParentKey = new Map<string, EnvironmentThreadShell[]>();
  const rootShells: EnvironmentThreadShell[] = [];

  for (const shell of filtered) {
    const parentKey = resolveParentKey(shell, filteredByKey);
    if (parentKey === null) {
      rootShells.push(shell);
    } else {
      const list = childrenByParentKey.get(parentKey) ?? [];
      list.push(shell);
      childrenByParentKey.set(parentKey, list);
    }
  }

  const activeMemo = new Map<string, boolean>();
  const isSubtreeActive = (
    shell: EnvironmentThreadShell,
    visiting = new Set<string>(),
  ): boolean => {
    const k = shellThreadMapKey(shell.environmentId, shell.id);
    const cached = activeMemo.get(k);
    if (cached !== undefined) return cached;
    if (visiting.has(k)) return false;
    visiting.add(k);
    let active = isFlowStatusActive(deriveThreadFlowStatus(shell));
    if (!active) {
      for (const child of childrenByParentKey.get(k) ?? []) {
        if (isSubtreeActive(child, visiting)) {
          active = true;
          break;
        }
      }
    }
    activeMemo.set(k, active);
    return active;
  };

  // Sort candidate root shells deterministically so default selection matches buildLiveFlowGraph.
  const activeKey = input.activeThreadRef
    ? shellThreadMapKey(input.activeThreadRef.environmentId, input.activeThreadRef.threadId)
    : null;
  let activeRootKey: string | null = null;
  if (activeKey && byKey.has(activeKey)) {
    let cursor: EnvironmentThreadShell | undefined = byKey.get(activeKey);
    const guard = new Set<string>();
    while (cursor) {
      const k = shellThreadMapKey(cursor.environmentId, cursor.id);
      if (guard.has(k)) break;
      guard.add(k);
      const pKey = resolveParentKey(cursor, filteredByKey);
      if (!pKey) {
        activeRootKey = k;
        break;
      }
      cursor = filteredByKey.get(pKey);
    }
  }

  rootShells.sort((left, right) => {
    const leftKey = shellThreadMapKey(left.environmentId, left.id);
    const rightKey = shellThreadMapKey(right.environmentId, right.id);
    const leftCurrent = leftKey === activeRootKey ? 1 : 0;
    const rightCurrent = rightKey === activeRootKey ? 1 : 0;
    if (leftCurrent !== rightCurrent) return rightCurrent - leftCurrent;

    const leftActive = isSubtreeActive(left) ? 1 : 0;
    const rightActive = isSubtreeActive(right) ? 1 : 0;
    if (leftActive !== rightActive) return rightActive - leftActive;

    const leftMulti = (childrenByParentKey.get(leftKey)?.length ?? 0) > 0 ? 1 : 0;
    const rightMulti = (childrenByParentKey.get(rightKey)?.length ?? 0) > 0 ? 1 : 0;
    if (leftMulti !== rightMulti) return rightMulti - leftMulti;

    return toEpochMs(right.updatedAt, 0) - toEpochMs(left.updatedAt, 0);
  });

  const activeRoots = rootShells.filter((root) => isSubtreeActive(root));
  const isMultiActiveView =
    input.selectedFlowId === "all-active" ||
    (input.selectedFlowId === "auto" && activeRoots.length > 1);
  let primaryRoot: EnvironmentThreadShell | undefined;

  if (
    input.selectedFlowId !== "auto" &&
    input.selectedFlowId !== "all-active" &&
    filteredByKey.has(input.selectedFlowId)
  ) {
    primaryRoot = filteredByKey.get(input.selectedFlowId);
  } else if (isMultiActiveView) {
    primaryRoot =
      (activeRootKey
        ? activeRoots.find((r) => shellThreadMapKey(r.environmentId, r.id) === activeRootKey)
        : undefined) ??
      activeRoots[0] ??
      rootShells[0];
  } else if (activeRootKey && filteredByKey.has(activeRootKey)) {
    primaryRoot = filteredByKey.get(activeRootKey);
  } else {
    primaryRoot = activeRoots[0] ?? rootShells[0];
  }

  if (!primaryRoot) {
    return { primaryRootRef: null, secondaryRefs: [] };
  }

  const primaryRootRef = scopeThreadRef(primaryRoot.environmentId, primaryRoot.id);
  const primaryKey = shellThreadMapKey(primaryRoot.environmentId, primaryRoot.id);
  const secondaryRefs: ScopedThreadRef[] = [];
  const seenKeys = new Set<string>([primaryKey]);

  const pushSecondary = (ref: ScopedThreadRef) => {
    if (secondaryRefs.length >= maxSecondary) return;
    const k = shellThreadMapKey(ref.environmentId, ref.threadId);
    if (seenKeys.has(k)) return;
    seenKeys.add(k);
    secondaryRefs.push(ref);
  };

  // Reserve secondary slots for other active workflow roots first in multi-active views so
  // one large primary root cannot starve sibling active workflows' native telemetry.
  if (isMultiActiveView) {
    for (const activeRoot of activeRoots) {
      pushSecondary(scopeThreadRef(activeRoot.environmentId, activeRoot.id));
    }
  }

  if (input.primaryRootProjection && input.primaryRootProjection.thread.id === primaryRoot.id) {
    const primaryScope = resolveRootLatestRunScope(
      primaryKey,
      primaryRoot,
      input.primaryRootProjection,
    );
    const isSubagentInLatestRun = (subagent: OrchestrationV2Subagent): boolean => {
      if (!primaryScope.hasBoundary) return true;
      if (isFlowStatusActive(deriveSubagentStatus(subagent.status))) return true;
      if (
        primaryScope.referencedTaskIds.has(String(subagent.id)) ||
        primaryScope.referencedSubagentIds.has(String(subagent.id))
      ) {
        return true;
      }
      if (subagent.runId !== null) {
        return primaryScope.runIds.has(String(subagent.runId));
      }
      if (primaryScope.turnStartMs !== null) {
        return toEpochMs(subagent.updatedAt, 0) >= primaryScope.turnStartMs;
      }
      return true;
    };
    const sortedSubagents = [...input.primaryRootProjection.subagents].sort((left, right) => {
      const leftAct = isFlowStatusActive(deriveSubagentStatus(left.status)) ? 1 : 0;
      const rightAct = isFlowStatusActive(deriveSubagentStatus(right.status)) ? 1 : 0;
      if (leftAct !== rightAct) return rightAct - leftAct;
      const leftInRun = isSubagentInLatestRun(left) ? 1 : 0;
      const rightInRun = isSubagentInLatestRun(right) ? 1 : 0;
      if (leftInRun !== rightInRun) return rightInRun - leftInRun;
      return toEpochMs(right.updatedAt, 0) - toEpochMs(left.updatedAt, 0);
    });
    for (const subagent of sortedSubagents) {
      if (subagent.childThreadId !== null) {
        pushSecondary(scopeThreadRef(primaryRoot.environmentId, subagent.childThreadId));
      } else if (subagent.remoteChild) {
        pushSecondary(
          scopeThreadRef(subagent.remoteChild.environmentId, subagent.remoteChild.threadId),
        );
      }
      for (const wfAgent of subagent.workflow?.agents ?? []) {
        if (wfAgent.childThreadId) {
          pushSecondary(scopeThreadRef(primaryRoot.environmentId, wfAgent.childThreadId));
        }
      }
    }
  }

  // BFS descendants across visible roots (primary first, then other active roots), prioritizing active subtrees.
  const queue: string[] = [primaryKey];
  if (isMultiActiveView) {
    for (const activeRoot of activeRoots) {
      const rk = shellThreadMapKey(activeRoot.environmentId, activeRoot.id);
      if (rk !== primaryKey) {
        queue.push(rk);
      }
    }
  }
  const visitedParentKeys = new Set<string>();
  while (queue.length > 0 && secondaryRefs.length < maxSecondary) {
    const curKey = queue.shift()!;
    if (visitedParentKeys.has(curKey)) continue;
    visitedParentKeys.add(curKey);
    const children = [...(childrenByParentKey.get(curKey) ?? [])].sort((left, right) => {
      const leftAct = isSubtreeActive(left) ? 1 : 0;
      const rightAct = isSubtreeActive(right) ? 1 : 0;
      if (leftAct !== rightAct) return rightAct - leftAct;
      return toEpochMs(right.updatedAt, 0) - toEpochMs(left.updatedAt, 0);
    });
    for (const childShell of children) {
      pushSecondary(scopeThreadRef(childShell.environmentId, childShell.id));
      queue.push(shellThreadMapKey(childShell.environmentId, childShell.id));
    }
  }

  return { primaryRootRef, secondaryRefs };
}

function extractActivities(input: {
  readonly visibleWorkflows: ReadonlyArray<LiveFlowWorkflow>;
  readonly projectionsByThreadKey: ReadonlyMap<string, OrchestrationV2ThreadProjection>;
  readonly nowMs: number;
  readonly resolve: MessageResolver;
}): ReadonlyArray<LiveFlowActivityItem> {
  const { visibleWorkflows, projectionsByThreadKey, nowMs, resolve } = input;
  const items: LiveFlowActivityItem[] = [];
  const seenIds = new Set<string>();

  const pushItem = (item: LiveFlowActivityItem) => {
    if (seenIds.has(item.id)) return;
    seenIds.add(item.id);
    items.push(item);
  };

  for (const workflow of visibleWorkflows) {
    const workflowNodes = collectTreeNodes(workflow.root);
    const nodeById = new Map<string, LiveFlowNode>();
    for (const node of workflowNodes) {
      nodeById.set(node.id, node);
    }

    for (const edge of workflow.edges) {
      const source = nodeById.get(edge.sourceId);
      const target = nodeById.get(edge.targetId);
      if (!source || !target) continue;
      if (edge.kind === "delegation") {
        pushItem({
          id: `edge:${edge.id}`,
          timestampMs: edge.timestampMs,
          agentTitle: source.title,
          kind: "delegation",
          summary:
            edge.detail ?? resolve(msg("Delegated task to {target}", { target: target.title })),
          threadId: target.threadId ?? source.threadId,
          environmentId: target.environmentId ?? source.environmentId,
        });
      } else if (edge.kind === "result") {
        pushItem({
          id: `edge:${edge.id}`,
          timestampMs: edge.timestampMs,
          agentTitle: source.title,
          kind: edge.failed ? "error" : "result",
          summary:
            edge.detail ??
            (edge.failed
              ? resolve(msg("Reported failure to {target}", { target: target.title }))
              : resolve(msg("Returned result to {target}", { target: target.title }))),
          threadId: source.threadId ?? target.threadId,
          environmentId: source.environmentId ?? target.environmentId,
        });
      } else {
        pushItem({
          id: `edge:${edge.id}`,
          timestampMs: edge.timestampMs,
          agentTitle: source.title,
          kind: "message",
          summary:
            edge.detail ?? resolve(msg("Sent message to {target}", { target: target.title })),
          threadId: target.threadId ?? source.threadId,
          environmentId: target.environmentId ?? source.environmentId,
        });
      }
    }

    for (const node of workflowNodes) {
      if (!node.environmentId || !node.threadId) continue;
      const projection = projectionsByThreadKey.get(
        shellThreadMapKey(node.environmentId, node.threadId),
      );
      if (!projection) continue;

      const subagentTitleByNodeId = new Map<string, string>();
      for (const subagent of projection.subagents) {
        const label =
          truncateLine(subagent.title, 48) ??
          truncateLine(subagent.prompt, 48) ??
          resolve(msg("Subagent"));
        subagentTitleByNodeId.set(String(subagent.id), label);
      }

      for (const row of projection.visibleTurnItems) {
        const turnItem = row.item;
        const timestampMs = toEpochMs(turnItem.updatedAt ?? turnItem.startedAt, nowMs);
        const agentTitle =
          (turnItem.nodeId ? subagentTitleByNodeId.get(String(turnItem.nodeId)) : undefined) ??
          node.title;

        const summarized = summarizeTurnItemForAction(turnItem, resolve);
        if (summarized && summarized.isSignificantStep) {
          pushItem({
            id: `turn:${node.id}:${turnItem.id}`,
            timestampMs,
            agentTitle,
            kind:
              summarized.kind === "alert"
                ? "error"
                : summarized.kind === "delegate"
                  ? "delegation"
                  : "tool",
            summary: summarized.detail ?? summarized.label,
            threadId: turnItem.threadId,
            environmentId: node.environmentId,
          });
          continue;
        }

        if (turnItem.type === "assistant_message") {
          const preview = truncateLine(stripMarkdown(turnItem.text), 110);
          if (preview && !turnItem.streaming) {
            pushItem({
              id: `turn:${node.id}:${turnItem.id}`,
              timestampMs,
              agentTitle,
              kind: "message",
              summary: preview,
              threadId: turnItem.threadId,
              environmentId: node.environmentId,
            });
          }
        }
      }
    }
  }

  return items
    .sort((left, right) => right.timestampMs - left.timestampMs)
    .slice(0, MAX_ACTIVITY_ITEMS);
}

export function buildLiveFlowGraph(input: BuildLiveFlowGraphInput): LiveFlowGraph {
  const { threads, selectedProjectId, activeThreadRef, nowMs } = input;
  const resolve = input.resolve ?? m;
  const requestedFlowId = input.selectedFlowId ?? "auto";

  const projectionsByThreadKey = new Map<string, OrchestrationV2ThreadProjection>(
    input.projectionsByThreadKey ?? [],
  );
  if (input.activeProjection && activeThreadRef) {
    const key = shellThreadMapKey(activeThreadRef.environmentId, activeThreadRef.threadId);
    if (!projectionsByThreadKey.has(key)) {
      projectionsByThreadKey.set(key, input.activeProjection);
    }
  }

  const { byKey, eligible } = collectEligibleThreads(threads, activeThreadRef);
  const filtered = selectProjectScopedThreads(byKey, eligible, selectedProjectId);
  const filteredByKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of filtered) {
    filteredByKey.set(shellThreadMapKey(shell.environmentId, shell.id), shell);
  }

  const recordsByKey = new Map<string, MutableNodeRecord>();
  for (const shell of filtered) {
    const key = shellThreadMapKey(shell.environmentId, shell.id);
    const status = deriveThreadFlowStatus(shell);
    const isActive = isFlowStatusActive(status);
    const startedAtMs = toEpochMs(
      shell.latestRun?.startedAt ?? shell.latestRun?.requestedAt ?? shell.createdAt,
      toEpochMs(shell.createdAt, nowMs),
    );
    const updatedAtMs = toEpochMs(shell.updatedAt, startedAtMs);
    const endedAtMs = isActive
      ? null
      : toEpochMs(shell.latestRun?.completedAt ?? shell.updatedAt, updatedAtMs);

    const projection = projectionsByThreadKey.get(key);
    const excludeNodeIds =
      projection && projection.subagents.length > 0
        ? new Set(projection.subagents.map((sub) => String(sub.id)))
        : undefined;
    const telemetry = projection
      ? extractProjectionTelemetry(projection, {
          nodeIdFilter: null,
          excludeNodeIds,
          nodeStatus: status,
          nowMs,
          resolve,
        })
      : null;
    const shellAction = deriveShellAction(shell, status, resolve);
    const currentAction = status === "done" ? null : (telemetry?.currentAction ?? shellAction);
    const resolvedRun = projection
      ? resolveRunModelAndEffort(projection, shell.modelSelection, resolve)
      : null;
    const resolvedModel = resolvedRun?.modelName ?? shell.modelSelection.model;
    const effortLabel =
      resolvedRun?.effortLabel ?? formatEffortLabel(shell.modelSelection.options, resolve);

    const record: MutableNodeRecord = {
      key,
      parentKey: resolveParentKey(shell, filteredByKey),
      node: {
        id: key,
        threadId: shell.id,
        environmentId: shell.environmentId,
        projectId: shell.projectId,
        title: shell.title.trim() || resolve(msg("Untitled thread")),
        role:
          shell.lineage.relationshipToParent === "subagent" || shell.delegatedFrom != null
            ? "subagent"
            : "orchestrator",
        providerLabel: formatProviderName(
          shell.runtime?.providerInstanceId ?? shell.providerInstanceId,
          shell.runtime?.providerName,
          resolve,
        ),
        modelLabel: formatShortModelName(resolvedModel, resolve),
        effortLabel,
        agentBadgeLabel: null,
        status,
        inLatestRun: true,
        activityLine: isActive ? (currentAction?.text ?? null) : null,
        currentAction,
        recentSteps: telemetry?.recentSteps ?? [],
        toolCalls: telemetry?.toolCalls ?? [],
        usedSkills: mergeSkillUsageLists(
          telemetry?.usedSkills ?? [],
          extractMentionSkillsList(shell.goal?.objective, updatedAtMs),
        ),
        communications: [],
        startedAtMs,
        endedAtMs,
        updatedAtMs,
        prompt: cleanDisplaySummary(shell.goal?.objective, 280),
        resultSummary:
          status === "failed"
            ? (telemetry?.failedMessage ?? cleanDisplaySummary(shell.runtime?.lastError, 280))
            : null,
        branch: shell.branch,
        children: [],
      },
      children: [],
      subagentIds: new Set(),
      subagentRunRefs: [],
      childRunActivityMs: projectionRunActivityMs(projection) ?? shellRunActivityMs(shell),
    };
    recordsByKey.set(key, record);
  }

  // Merge rich subagent telemetry from all loaded projections matching nodes in this view.
  for (const [parentKey, projection] of projectionsByThreadKey.entries()) {
    const parentRecord = recordsByKey.get(parentKey);
    if (!parentRecord || parentRecord.node.environmentId === null) continue;
    const parentEnvId = parentRecord.node.environmentId;

    const subagentKeyByNodeId = new Map<string, string>();
    for (const subagent of projection.subagents) {
      const childEnvId = subagent.remoteChild?.environmentId ?? parentEnvId;
      const childThreadId = subagent.remoteChild?.threadId ?? subagent.childThreadId;
      const linkedKey = childThreadId ? shellThreadMapKey(childEnvId, childThreadId) : null;
      subagentKeyByNodeId.set(
        String(subagent.id),
        linkedKey ?? `subagent:${parentKey}:${subagent.id}`,
      );
    }

    for (const subagent of projection.subagents) {
      const childEnvId = subagent.remoteChild?.environmentId ?? parentEnvId;
      const childThreadId = subagent.remoteChild?.threadId ?? subagent.childThreadId;
      const linkedKey = childThreadId ? shellThreadMapKey(childEnvId, childThreadId) : null;
      const targetKey = linkedKey ?? `subagent:${parentKey}:${subagent.id}`;
      const resolvedSubParentKey = subagentKeyByNodeId.get(String(subagent.parentNodeId));
      const effectiveParentKey =
        resolvedSubParentKey && resolvedSubParentKey !== targetKey
          ? resolvedSubParentKey
          : parentKey;

      if (linkedKey && recordsByKey.has(linkedKey)) {
        const childRecord = recordsByKey.get(linkedKey)!;
        childRecord.node = enrichNodeFromSubagent(childRecord.node, subagent, nowMs, resolve);
        childRecord.subagentIds.add(String(subagent.id));
        if (subagent.runId !== null) {
          childRecord.subagentRunRefs.push({
            ownerThreadKey: parentKey,
            runId: String(subagent.runId),
          });
        }
        if (
          (childRecord.parentKey === null || resolvedSubParentKey !== undefined) &&
          childRecord.key !== effectiveParentKey
        ) {
          recordsByKey.set(linkedKey, { ...childRecord, parentKey: effectiveParentKey });
        }
      } else if (!recordsByKey.has(targetKey)) {
        const childProjection = linkedKey ? projectionsByThreadKey.get(linkedKey) : undefined;
        const syntheticNode = buildSyntheticSubagentNode({
          key: targetKey,
          subagent,
          parentEnvironmentId: parentEnvId,
          projectId: projection.thread.projectId,
          parentProjection: projection,
          childProjection,
          nowMs,
          resolve,
        });
        recordsByKey.set(targetKey, {
          key: targetKey,
          parentKey: effectiveParentKey,
          node: syntheticNode,
          children: [],
          subagentIds: new Set([String(subagent.id)]),
          subagentRunRefs:
            subagent.runId !== null
              ? [{ ownerThreadKey: parentKey, runId: String(subagent.runId) }]
              : [],
          childRunActivityMs: projectionRunActivityMs(childProjection),
        });
      }

      for (const wfAgent of subagent.workflow?.agents ?? []) {
        const wfChildThreadId = wfAgent.childThreadId ?? null;
        const wfLinkedKey = wfChildThreadId
          ? shellThreadMapKey(parentEnvId, wfChildThreadId)
          : null;
        const wfAgentKey = wfAgent.agentId ?? String(wfAgent.index);
        const wfKey = wfLinkedKey ?? `workflow-agent:${targetKey}:${wfAgentKey}`;
        if (wfLinkedKey && recordsByKey.has(wfLinkedKey)) {
          const existing = recordsByKey.get(wfLinkedKey)!;
          existing.subagentIds.add(String(subagent.id));
          if (subagent.runId !== null) {
            existing.subagentRunRefs.push({
              ownerThreadKey: parentKey,
              runId: String(subagent.runId),
            });
          }
          if (existing.parentKey === null && existing.key !== targetKey) {
            recordsByKey.set(wfLinkedKey, { ...existing, parentKey: targetKey });
          }
          continue;
        }
        if (recordsByKey.has(wfKey)) continue;

        const wfStatus: LiveFlowStatus =
          wfAgent.state === "failed"
            ? "failed"
            : wfAgent.state === "completed"
              ? "done"
              : wfAgent.state === "queued"
                ? "waiting"
                : "working";
        const wfActive = isFlowStatusActive(wfStatus);
        const wfChildProjection = wfLinkedKey ? projectionsByThreadKey.get(wfLinkedKey) : undefined;
        const wfTelemetry = wfChildProjection
          ? extractProjectionTelemetry(wfChildProjection, {
              nodeIdFilter: null,
              nodeStatus: wfStatus,
              nowMs,
              resolve,
            })
          : null;
        const wfResolved = wfChildProjection
          ? resolveRunModelAndEffort(wfChildProjection, null, resolve)
          : null;
        const wfEffort =
          wfResolved?.effortLabel ??
          formatEffortLabel(wfAgent.effort ? { effort: wfAgent.effort } : undefined, resolve);
        const wfModel = wfResolved?.modelName ?? wfAgent.model;
        const wfStartedAtMs =
          wfAgent.startedAt ?? wfAgent.queuedAt ?? parentRecord.node.startedAtMs;
        const wfUpdatedAtMs = wfAgent.completedAt ?? wfAgent.startedAt ?? wfAgent.queuedAt ?? nowMs;
        const wfAction: LiveFlowAction | null = wfActive
          ? {
              text:
                wfStatus === "waiting" ? resolve(msg("Waiting")) : resolve(msg("Running subagent")),
              kind: wfStatus === "waiting" ? "wait" : "run",
            }
          : wfStatus === "failed"
            ? {
                text: cleanDisplaySummary(wfAgent.result, 72) ?? resolve(msg("Subagent failed")),
                kind: "alert",
              }
            : null;

        recordsByKey.set(wfKey, {
          key: wfKey,
          parentKey: targetKey,
          node: {
            id: wfKey,
            threadId: wfChildThreadId,
            environmentId: wfChildThreadId ? parentEnvId : null,
            projectId: projection.thread.projectId,
            title:
              truncateLine(wfAgent.label, 72) ??
              cleanDisplaySummary(wfAgent.prompt, 72) ??
              resolve(msg("Subagent task")),
            role: "subagent",
            providerLabel: formatProviderName(
              subagent.providerInstanceId,
              subagent.driver,
              resolve,
            ),
            modelLabel: formatShortModelName(wfModel, resolve),
            effortLabel: wfEffort,
            agentBadgeLabel: null,
            status: wfStatus,
            inLatestRun: true,
            activityLine: wfActive ? (wfAction?.text ?? null) : null,
            currentAction: wfAction,
            recentSteps: wfTelemetry?.recentSteps ?? [],
            toolCalls: wfTelemetry?.toolCalls ?? [],
            usedSkills: mergeSkillUsageLists(
              wfTelemetry?.usedSkills ?? [],
              extractMentionSkillsList(wfAgent.prompt, wfUpdatedAtMs),
            ),
            communications: [],
            startedAtMs: wfStartedAtMs,
            endedAtMs: wfActive ? null : (wfAgent.completedAt ?? wfUpdatedAtMs),
            updatedAtMs: wfUpdatedAtMs,
            prompt: cleanDisplaySummary(wfAgent.prompt, 280),
            resultSummary: cleanDisplaySummary(wfAgent.result, 280),
            branch: wfChildProjection?.thread.branch ?? null,
            children: [],
          },
          children: [],
          subagentIds: new Set([String(subagent.id)]),
          subagentRunRefs:
            subagent.runId !== null
              ? [{ ownerThreadKey: parentKey, runId: String(subagent.runId) }]
              : [],
          childRunActivityMs: projectionRunActivityMs(wfChildProjection),
        });
      }
    }
  }

  // Build parent -> child adjacency cleanly, breaking cycles back to root level if malformed.
  const rootRecords: MutableNodeRecord[] = [];
  for (const record of recordsByKey.values()) {
    if (record.parentKey && recordsByKey.has(record.parentKey)) {
      const parent = recordsByKey.get(record.parentKey)!;
      if (!wouldCreateCycle(record.key, parent, recordsByKey)) {
        parent.children.push(record);
        continue;
      }
    }
    rootRecords.push(record);
  }

  const visited = new Set<string>();
  const builtRoots = rootRecords.map((root) => {
    const rootScope = resolveRootLatestRunScope(
      root.key,
      filteredByKey.get(root.key),
      projectionsByThreadKey.get(root.key),
    );
    return finalizeNode(root, "orchestrator", visited, resolve, rootScope, new Map());
  });
  const workflows = builtRoots.map((rawRoot) =>
    finalizeWorkflow({
      rawRoot,
      projectionsByThreadKey,
      resolve,
    }),
  );

  const activeKey =
    activeThreadRef === null
      ? null
      : shellThreadMapKey(activeThreadRef.environmentId, activeThreadRef.threadId);

  workflows.sort((left, right) => {
    const leftActive = left.isActive ? 1 : 0;
    const rightActive = right.isActive ? 1 : 0;
    if (leftActive !== rightActive) return rightActive - leftActive;

    const leftCurrent = containsThread(left.root, activeKey) ? 1 : 0;
    const rightCurrent = containsThread(right.root, activeKey) ? 1 : 0;
    if (leftCurrent !== rightCurrent) return rightCurrent - leftCurrent;

    const leftMulti = left.agentCount > 1 ? 1 : 0;
    const rightMulti = right.agentCount > 1 ? 1 : 0;
    if (leftMulti !== rightMulti) return rightMulti - leftMulti;

    return right.updatedAtMs - left.updatedAtMs;
  });

  const resolvedSelectedFlowId = resolveSelectedFlowId({
    workflows,
    activeThreadKey: activeKey,
    requestedFlowId,
  });

  const visibleWorkflows =
    resolvedSelectedFlowId === null
      ? []
      : resolvedSelectedFlowId === "all-active"
        ? workflows.filter((workflow) => workflow.isActive)
        : workflows.filter((workflow) => workflow.id === resolvedSelectedFlowId);

  const visibleIds = new Set(visibleWorkflows.map((workflow) => workflow.id));
  const roots = visibleWorkflows.map((workflow) => workflow.root);
  const edges = visibleWorkflows.flatMap((workflow) => workflow.edges);

  const visibleNodes = visibleWorkflows.flatMap((workflow) => collectTreeNodes(workflow.root));
  const visibleCounts = countTreeCounts(visibleNodes);

  // Count any active agents outside the currently visible workflow(s) across all eligible threads.
  const visibleThreadKeys = new Set<string>();
  for (const node of visibleNodes) {
    if (node.environmentId && node.threadId) {
      visibleThreadKeys.add(shellThreadMapKey(node.environmentId, node.threadId));
    }
  }
  let otherActiveCount = 0;
  for (const workflow of workflows) {
    if (visibleIds.has(workflow.id)) continue;
    otherActiveCount += workflow.workingCount + workflow.waitingCount + workflow.needsYouCount;
  }
  for (const shell of eligible) {
    const k = shellThreadMapKey(shell.environmentId, shell.id);
    if (filteredByKey.has(k) || visibleThreadKeys.has(k)) continue;
    if (isFlowStatusActive(deriveThreadFlowStatus(shell))) {
      otherActiveCount += 1;
    }
  }

  const activities = extractActivities({
    visibleWorkflows,
    projectionsByThreadKey,
    nowMs,
    resolve,
  });

  const activeCount =
    visibleCounts.workingCount + visibleCounts.waitingCount + visibleCounts.needsYouCount;

  return {
    workflows,
    visibleWorkflows,
    selectedFlowId: resolvedSelectedFlowId,
    roots,
    edges,
    summary: {
      workingAgents: visibleCounts.workingCount,
      waitingAgents: visibleCounts.waitingCount,
      needsYouAgents: visibleCounts.needsYouCount,
      idleAgents: visibleCounts.idleCount,
      failedAgents: visibleCounts.failedCount,
      inactiveAgents: visibleCounts.inactiveCount,
      activeRunAgents: visibleCounts.activeRunCount,
      totalAgents: visibleNodes.length,
      activeModels: visibleCounts.activeModels,
      currentRunModels: visibleCounts.currentRunModels,
      inactiveModels: visibleCounts.inactiveModels,
      flowModels: visibleCounts.allModels,
      otherActiveCount,
    },
    activities,
    activeCount,
    totalCount: visibleNodes.length,
  };
}

function wouldCreateCycle(
  candidateChildKey: string,
  parent: MutableNodeRecord,
  recordsByKey: ReadonlyMap<string, MutableNodeRecord>,
): boolean {
  const seen = new Set<string>([candidateChildKey]);
  let cursor: MutableNodeRecord | undefined = parent;
  while (cursor) {
    if (seen.has(cursor.key)) return true;
    seen.add(cursor.key);
    cursor = cursor.parentKey ? recordsByKey.get(cursor.parentKey) : undefined;
  }
  return false;
}

/* oxlint-disable t3code/no-untranslated-copy -- illustrative sample flow data matches English demo fixture */
export function buildDemoLiveFlowGraph(
  tick: number,
  repoLabel = "Workspace",
  resolve: MessageResolver = m,
): LiveFlowGraph {
  const phase = ((tick % 4) + 4) % 4;
  const baseTime = 1_764_000_000_000;

  // Phase 0 matches the mockup's initial composition: Neon Running -> Agent 01 Running, Agent 02 Running, Agent 03 Done.
  const rootStatus: LiveFlowStatus =
    phase === 0 ? "working" : phase === 1 ? "waiting" : phase === 2 ? "working" : "done";
  const child1Status: LiveFlowStatus = phase === 0 ? "working" : "done";
  const child2Status: LiveFlowStatus = phase <= 1 ? "working" : "done";
  const child3Status: LiveFlowStatus = phase === 2 ? "working" : "done";

  const rootActionByPhase: Record<number, LiveFlowAction | null> = {
    0: { text: "Delegating 3 parallel tasks", kind: "delegate" },
    1: { text: "Waiting on Spec alignment review", kind: "wait" },
    2: { text: "Synthesizing results", kind: "plan" },
    3: null,
  };
  const child1ActionByPhase: Record<number, LiveFlowAction | null> = {
    0: { text: "Editing health-check.ts thresholds", kind: "edit" },
    1: null,
    2: null,
    3: null,
  };
  const child2ActionByPhase: Record<number, LiveFlowAction | null> = {
    0: { text: "Auditing diff alignment & retry edge cases", kind: "search" },
    1: { text: "Verifying fallback recovery paths", kind: "think" },
    2: null,
    3: null,
  };
  const child3ActionByPhase: Record<number, LiveFlowAction | null> = {
    0: null,
    1: null,
    2: { text: "Running: vp run build:desktop", kind: "run" },
    3: null,
  };

  const agent01 = resolve(msg("Agent {index}", { index: "01" }));
  const agent02 = resolve(msg("Agent {index}", { index: "02" }));
  const agent03 = resolve(msg("Agent {index}", { index: "03" }));
  const highLabel = resolve(msg("High"));
  const extraHighLabel = resolve(msg("Extra high"));
  const maxLabel = resolve(msg("Max"));

  const child1: LiveFlowNode = {
    id: "demo:child-1",
    threadId: null,
    environmentId: null,
    projectId: null,
    title: "API health monitor",
    role: "subagent",
    providerLabel: "Codex",
    modelLabel: "GPT-6.2 Sol",
    effortLabel: highLabel,
    agentBadgeLabel: agent01,
    status: child1Status,
    inLatestRun: true,
    activityLine: child1ActionByPhase[phase]?.text ?? null,
    currentAction: child1ActionByPhase[phase] ?? null,
    recentSteps: [
      {
        id: "demo:c1-s2",
        timestampMs: baseTime + 42_000,
        kind: "run",
        label: phase >= 1 ? "Ran: pnpm test health-check" : "Running: pnpm test health-check",
        detail: "pnpm test src/health-check.test.ts",
        active: phase === 0,
        failed: false,
      },
      {
        id: "demo:c1-s1",
        timestampMs: baseTime + 22_000,
        kind: "edit",
        label: "Edited health-check.ts",
        detail: "Added 10-minute escalation threshold",
        active: false,
        failed: false,
      },
    ],
    toolCalls: [
      {
        id: "demo:c1-tc-3",
        timestampMs: baseTime + 42_000,
        durationMs: 4200,
        category: "command",
        kind: "run",
        label: phase >= 1 ? "Ran tests" : "Running tests",
        toolName: "shell",
        badge: null,
        detail: "pnpm test src/health-check.test.ts",
        inputPreview: "pnpm test src/health-check.test.ts",
        outputPreview: phase >= 1 ? "PASS src/health-check.test.ts (8 tests)" : null,
        status: phase === 0 ? "running" : "done",
      },
      {
        id: "demo:c1-tc-2",
        timestampMs: baseTime + 22_000,
        durationMs: 310,
        category: "file",
        kind: "edit",
        label: "Edited health-check.ts",
        toolName: "file_change",
        badge: "+42 -6",
        detail: "Added 10-minute escalation threshold",
        inputPreview: "src/monitoring/health-check.ts",
        outputPreview: "Added 10m consecutive failure counter and webhook escalation.",
        status: "done",
      },
      {
        id: "demo:c1-tc-1",
        timestampMs: baseTime + 15_000,
        durationMs: 45,
        category: "skill",
        kind: "plan",
        label: "Read skill: kit-implement",
        toolName: "read_file",
        badge: "kit-implement",
        detail: "skills/kit-implement/SKILL.md",
        inputPreview: "skills/kit-implement/SKILL.md",
        outputPreview: "Loaded engineering implementation skill instructions.",
        status: "done",
      },
    ],
    usedSkills: [
      {
        name: "kit-implement",
        count: 1,
        source: "skill_file",
        lastUsedAtMs: baseTime + 15_000,
      },
    ],
    communications: [],
    startedAtMs: baseTime + 5_000,
    endedAtMs: child1Status === "done" ? baseTime + 52_000 : null,
    updatedAtMs: baseTime + 52_000,
    prompt: `Build the 10-minute API health monitor for ${repoLabel}.`,
    resultSummary:
      child1Status === "done"
        ? "Implemented health monitor service and verified alert thresholds."
        : null,
    branch: "feat/health-monitor",
    children: [],
  };

  const child2: LiveFlowNode = {
    id: "demo:child-2",
    threadId: null,
    environmentId: null,
    projectId: null,
    title: "Spec alignment review",
    role: "subagent",
    providerLabel: "Codex",
    modelLabel: "GPT-6.2 Sol",
    effortLabel: extraHighLabel,
    agentBadgeLabel: agent02,
    status: child2Status,
    inLatestRun: true,
    activityLine: child2ActionByPhase[phase]?.text ?? null,
    currentAction: child2ActionByPhase[phase] ?? null,
    recentSteps: [
      {
        id: "demo:c2-s1",
        timestampMs: baseTime + 58_000,
        kind: "search",
        label: "Searched spec diff hunks",
        detail: "Verified schema edge cases",
        active: phase === 0,
        failed: false,
      },
    ],
    toolCalls: [
      {
        id: "demo:c2-tc-3",
        timestampMs: baseTime + 70_000,
        durationMs: 880,
        category: "mcp",
        kind: "run",
        label: "Called list pull requests",
        toolName: "mcp__github__list_pull_requests",
        badge: "github",
        detail: "state: open",
        inputPreview: "repo: acme/platform\nstate: open",
        outputPreview: "Fetched 3 open PR diffs for parity audit.",
        status: phase <= 1 ? "running" : "done",
      },
      {
        id: "demo:c2-tc-2",
        timestampMs: baseTime + 58_000,
        durationMs: 190,
        category: "search",
        kind: "search",
        label: "Searched spec diff hunks",
        toolName: "file_search",
        badge: "12",
        detail: "Verified schema edge cases",
        inputPreview: "escalationThreshold|retryPolicy",
        outputPreview: "src/monitoring/config.ts:14\nsrc/monitoring/retry.ts:42",
        status: "done",
      },
      {
        id: "demo:c2-tc-1",
        timestampMs: baseTime + 20_000,
        durationMs: 25,
        category: "skill",
        kind: "plan",
        label: "Used skill: kit-review",
        toolName: "Skill",
        badge: "kit-review",
        detail: null,
        inputPreview: "skill: kit-review",
        outputPreview: "Loaded review checklist.",
        status: "done",
      },
    ],
    usedSkills: [
      {
        name: "kit-review",
        count: 1,
        source: "skill_tool",
        lastUsedAtMs: baseTime + 20_000,
      },
    ],
    communications: [],
    startedAtMs: baseTime + 9_000,
    endedAtMs: child2Status === "done" ? baseTime + 84_000 : null,
    updatedAtMs: baseTime + 84_000,
    prompt: "Perform an adversarial review of the spec alignment diff for edge cases.",
    resultSummary:
      child2Status === "done" ? "Confirmed spec parity with zero blocking findings." : null,
    branch: "review/spec-alignment",
    children: [],
  };

  const child3: LiveFlowNode = {
    id: "demo:child-3",
    threadId: null,
    environmentId: null,
    projectId: null,
    title: "Desktop build & tests",
    role: "subagent",
    providerLabel: "Codex",
    modelLabel: "GPT-6.1 Terra",
    effortLabel: maxLabel,
    agentBadgeLabel: agent03,
    status: child3Status,
    inLatestRun: true,
    activityLine: child3ActionByPhase[phase]?.text ?? null,
    currentAction: child3ActionByPhase[phase] ?? null,
    recentSteps: [
      {
        id: "demo:c3-s1",
        timestampMs: baseTime + 88_000,
        kind: "run",
        label: phase === 2 ? "Running: vp run build:desktop" : "Ran: vp run build:desktop",
        detail: "6/6 workspace targets passing",
        active: phase === 2,
        failed: false,
      },
    ],
    toolCalls: [
      {
        id: "demo:c3-tc-1",
        timestampMs: baseTime + 88_000,
        durationMs: 14_200,
        category: "command",
        kind: "run",
        label: phase === 2 ? "Building project" : "Built project",
        toolName: "shell",
        badge: null,
        detail: "vp run build:desktop",
        inputPreview: "vp run build:desktop",
        outputPreview: phase === 2 ? null : "vp run: 6/6 successful.",
        status: phase === 2 ? "running" : "done",
      },
    ],
    usedSkills: [],
    communications: [],
    startedAtMs: baseTime + 12_000,
    endedAtMs: child3Status === "done" ? baseTime + 46_000 : null,
    updatedAtMs: baseTime + 104_000,
    prompt: "Run unit tests and desktop production bundle verification.",
    resultSummary:
      child3Status === "done" ? "All unit tests passed and desktop bundle built 6/6." : null,
    branch: "verify/desktop-bundle",
    children: [],
  };

  const root: LiveFlowNode = {
    id: "demo:root",
    threadId: null,
    environmentId: null,
    projectId: null,
    title: `${repoLabel} Release`,
    role: "orchestrator",
    providerLabel: "Antigravity",
    modelLabel: resolve(msg("Neon")),
    effortLabel: null,
    agentBadgeLabel: null,
    status: rootStatus,
    inLatestRun: true,
    activityLine: rootActionByPhase[phase]?.text ?? null,
    currentAction: rootActionByPhase[phase] ?? null,
    recentSteps: [
      {
        id: "demo:r-s1",
        timestampMs: baseTime + 12_000,
        kind: "delegate",
        label: "Delegated 3 worker tasks",
        detail: "Health monitor, spec review, and desktop build",
        active: phase === 0,
        failed: false,
      },
    ],
    toolCalls: [
      {
        id: "demo:r-tc-3",
        timestampMs: baseTime + 12_000,
        durationMs: 180,
        category: "agent",
        kind: "delegate",
        label: "Started delegated task",
        toolName: "delegate_task",
        badge: "t3-code",
        detail: "Delegated 3 worker tasks",
        inputPreview: "title: API health monitor / Spec alignment / Desktop build\nmode: async",
        outputPreview: "Dispatched 3 parallel workers cleanly.",
        status: "done",
      },
      {
        id: "demo:r-tc-2",
        timestampMs: baseTime + 4_500,
        durationMs: 35,
        category: "mcp",
        kind: "run",
        label: "Checked orchestrator capabilities",
        toolName: "orchestrator_capabilities",
        badge: "t3-code",
        detail: null,
        inputPreview: "{}",
        outputPreview: "Providers ready: Codex, Antigravity.",
        status: "done",
      },
      {
        id: "demo:r-tc-1",
        timestampMs: baseTime + 2_000,
        durationMs: 28,
        category: "skill",
        kind: "plan",
        label: "Read skill: kit-design",
        toolName: "read_file",
        badge: "kit-design",
        detail: "skills/kit-design/SKILL.md",
        inputPreview: "skills/kit-design/SKILL.md",
        outputPreview: "Loaded release orchestration design guide.",
        status: "done",
      },
    ],
    usedSkills: [
      {
        name: "kit-design",
        count: 1,
        source: "skill_file",
        lastUsedAtMs: baseTime + 2_000,
      },
    ],
    communications: [],
    startedAtMs: baseTime,
    endedAtMs: rootStatus === "done" ? baseTime + 112_000 : null,
    updatedAtMs: baseTime + 112_000,
    prompt: `Coordinate ${repoLabel} reliability monitoring, spec audit, and build verification.`,
    resultSummary:
      rootStatus === "done" ? "All 3 worker deliverables verified and merged cleanly." : null,
    branch: "main",
    children: [child1, child2, child3],
  };

  const workflow = finalizeWorkflow({
    rawRoot: root,
    projectionsByThreadKey: new Map(),
    resolve,
  });

  const nodes = collectTreeNodes(workflow.root);
  const counts = countTreeCounts(nodes);
  const activeCount = counts.workingCount + counts.waitingCount + counts.needsYouCount;

  const activities: ReadonlyArray<LiveFlowActivityItem> = [
    {
      id: "demo:act-5",
      timestampMs: baseTime + 104_000,
      agentTitle: agent03,
      kind: phase === 2 ? "tool" : "result",
      summary:
        phase === 2
          ? "Running vp run build:desktop"
          : "Returned desktop build verification (6/6 passing)",
      threadId: null,
      environmentId: null,
    },
    {
      id: "demo:act-4",
      timestampMs: baseTime + 84_000,
      agentTitle: agent02,
      kind: phase >= 2 ? "result" : "tool",
      summary:
        phase >= 2
          ? "Returned spec parity review to Orchestrator"
          : "Auditing diff alignment & retry edge cases",
      threadId: null,
      environmentId: null,
    },
    {
      id: "demo:act-3",
      timestampMs: baseTime + 52_000,
      agentTitle: agent01,
      kind: phase >= 1 ? "result" : "tool",
      summary:
        phase >= 1
          ? "Returned API health monitor implementation"
          : "Editing health-check.ts thresholds",
      threadId: null,
      environmentId: null,
    },
    {
      id: "demo:act-2",
      timestampMs: baseTime + 9_000,
      agentTitle: resolve(msg("Neon")),
      kind: "delegation",
      summary: "Delegated Spec alignment review (GPT-6.2 Sol · Extra high)",
      threadId: null,
      environmentId: null,
    },
    {
      id: "demo:act-1",
      timestampMs: baseTime + 5_000,
      agentTitle: resolve(msg("Neon")),
      kind: "delegation",
      summary:
        "Delegated API health monitor (GPT-6.2 Sol · High) & Desktop build (GPT-6.1 Terra · Max)",
      threadId: null,
      environmentId: null,
    },
  ];

  return {
    workflows: [workflow],
    visibleWorkflows: [workflow],
    selectedFlowId: workflow.id,
    roots: [workflow.root],
    edges: workflow.edges,
    summary: {
      workingAgents: counts.workingCount,
      waitingAgents: counts.waitingCount,
      needsYouAgents: counts.needsYouCount,
      idleAgents: counts.idleCount,
      failedAgents: counts.failedCount,
      inactiveAgents: counts.inactiveCount,
      activeRunAgents: counts.activeRunCount,
      totalAgents: nodes.length,
      activeModels: counts.activeModels,
      currentRunModels: counts.currentRunModels,
      inactiveModels: counts.inactiveModels,
      flowModels: counts.allModels,
      otherActiveCount: 0,
    },
    activities,
    activeCount,
    totalCount: nodes.length,
  };
}
/* oxlint-enable t3code/no-untranslated-copy */
