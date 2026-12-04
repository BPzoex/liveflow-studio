import { T, Var, useGT } from "gt-react";
import {
  AlertCircle,
  Box,
  Brain,
  Check,
  Clock,
  Code2,
  FilePenLine,
  GitBranch,
  ListChecks,
  MessageSquare,
  Minus,
  Plus,
  Scan,
  Search,
  Terminal,
  Wrench,
} from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import {
  isFlowStatusActive,
  type LiveFlowActionKind,
  type LiveFlowNode,
  type LiveFlowStatus,
} from "./liveFlowModel";

const ORCH_WIDTH = 384;
const AGENT_WIDTH = 312;
const DEFAULT_ORCH_HEIGHT = 82;
const DEFAULT_AGENT_HEIGHT = 152;
const H_GAP = 24;
const V_GAP = 68;
const ROW_V_GAP = 44;
const SPINE_GUTTER = 28;
const TREE_GAP = 72;
const CANVAS_PADDING = 44;
const CORNER_RADIUS = 14;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.6;
const ZOOM_STEP = 0.15;
const DEFAULT_VIEWPORT = { width: 1120, height: 640 };

type EdgeTone = "inactive" | "idle" | "active" | "needs" | "failed";

const EDGE_TONE_ORDER: Record<EdgeTone, number> = {
  inactive: 0,
  idle: 1,
  failed: 2,
  active: 3,
  needs: 4,
};

export function LiveFlowStatusPill({
  status,
  inactive = false,
}: {
  readonly status: LiveFlowStatus;
  readonly inactive?: boolean;
}) {
  if (inactive) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-live-flow-inactive-bg px-3 py-1 text-xs font-medium whitespace-nowrap text-live-flow-inactive-fg">
        <span className="size-1.5 rounded-full border border-current" aria-hidden />
        <T>Inactive</T>
      </span>
    );
  }
  switch (status) {
    case "done":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-live-flow-done-bg px-3 py-1 text-xs font-medium whitespace-nowrap text-live-flow-done-fg">
          <span className="size-1.5 rounded-full bg-current" aria-hidden />
          <T>Done</T>
        </span>
      );
    case "working":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-live-flow-working-bg px-3 py-1 text-xs font-medium whitespace-nowrap text-live-flow-working-fg">
          <span
            className="size-1.5 rounded-full bg-current motion-safe:animate-status-pulse"
            aria-hidden
          />
          <T>Running</T>
        </span>
      );
    case "waiting":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-live-flow-waiting-bg px-3 py-1 text-xs font-medium whitespace-nowrap text-live-flow-waiting-fg">
          <span className="size-1.5 rounded-full bg-current" aria-hidden />
          <T>Waiting</T>
        </span>
      );
    case "needs_you":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-live-flow-needs-bg px-3 py-1 text-xs font-medium whitespace-nowrap text-live-flow-needs-fg">
          <span
            className="size-1.5 rounded-full bg-current motion-safe:animate-status-pulse"
            aria-hidden
          />
          <T>Needs you</T>
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-live-flow-failed-bg px-3 py-1 text-xs font-medium whitespace-nowrap text-live-flow-failed-fg">
          <span className="size-1.5 rounded-full bg-current" aria-hidden />
          <T>Failed</T>
        </span>
      );
  }
}

export function LiveFlowRoleBadge({
  role,
  size = "md",
}: {
  readonly role: LiveFlowNode["role"];
  readonly size?: "md" | "lg";
}) {
  if (role === "orchestrator") {
    return (
      <div
        aria-hidden
        className={cn(
          "flex shrink-0 items-center justify-center rounded-xl bg-live-flow-orch-bg text-live-flow-orch-fg",
          size === "lg" ? "size-12" : "size-10",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className={cn("fill-current", size === "lg" ? "size-6" : "size-5")}
          aria-hidden
        >
          <path d="M12 2.5C12.55 7.45 16.55 11.45 21.5 12C16.55 12.55 12.55 16.55 12 21.5C11.45 16.55 7.45 12.55 2.5 12C7.45 11.45 11.45 7.45 12 2.5Z" />
        </svg>
      </div>
    );
  }
  return (
    <div
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl bg-live-flow-worker-bg text-live-flow-worker-fg",
        size === "lg" ? "size-12" : "size-10",
      )}
    >
      <Code2 className="size-4.5" strokeWidth={1.9} />
    </div>
  );
}

export function LiveFlowActionIcon({
  kind,
  className = "size-3.5 shrink-0",
}: {
  readonly kind: LiveFlowActionKind;
  readonly className?: string;
}) {
  switch (kind) {
    case "run":
      return <Terminal className={className} strokeWidth={2} aria-hidden />;
    case "edit":
      return <FilePenLine className={className} strokeWidth={2} aria-hidden />;
    case "search":
      return <Search className={className} strokeWidth={2} aria-hidden />;
    case "delegate":
      return <GitBranch className={className} strokeWidth={2} aria-hidden />;
    case "think":
      return <Brain className={className} strokeWidth={2} aria-hidden />;
    case "plan":
      return <ListChecks className={className} strokeWidth={2} aria-hidden />;
    case "message":
      return <MessageSquare className={className} strokeWidth={2} aria-hidden />;
    case "wait":
      return <Clock className={className} strokeWidth={2} aria-hidden />;
    case "alert":
      return <AlertCircle className={className} strokeWidth={2} aria-hidden />;
    case "done":
      return <Check className={className} strokeWidth={2.2} aria-hidden />;
  }
}

interface PositionedNode {
  readonly node: LiveFlowNode;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface LayoutEdge {
  readonly id: string;
  readonly path: string;
  readonly tone: EdgeTone;
}

interface TreeLayoutResult {
  readonly nodes: ReadonlyArray<PositionedNode>;
  readonly edges: ReadonlyArray<LayoutEdge>;
  readonly contentWidth: number;
  readonly contentHeight: number;
}

function edgeToneForStatus(status: LiveFlowStatus): EdgeTone {
  switch (status) {
    case "needs_you":
      return "needs";
    case "failed":
      return "failed";
    case "working":
    case "waiting":
      return "active";
    case "done":
      return "idle";
  }
}

function edgeToneForNode(node: LiveFlowNode): EdgeTone {
  if (!node.inLatestRun) return "inactive";
  return edgeToneForStatus(node.status);
}

function maxColumnsForWidth(width: number): number {
  if (width >= 1040) return 3;
  if (width >= 680) return 2;
  return 1;
}

function cardWidthForRole(role: LiveFlowNode["role"]): number {
  return role === "orchestrator" ? ORCH_WIDTH : AGENT_WIDTH;
}

function defaultCardHeightForRole(role: LiveFlowNode["role"]): number {
  return role === "orchestrator" ? DEFAULT_ORCH_HEIGHT : DEFAULT_AGENT_HEIGHT;
}

function buildOrthogonalPath(px: number, py: number, cx: number, cy: number): string {
  const dx = cx - px;
  const endY = cy - 5;
  const midY = py + Math.round((endY - py) * 0.48);
  if (Math.abs(dx) < 1) {
    return `M ${px} ${py} L ${cx} ${endY}`;
  }
  const r = Math.max(
    0,
    Math.min(CORNER_RADIUS, Math.abs(dx) / 2, Math.abs(midY - py), Math.abs(endY - midY)),
  );
  const sign = dx > 0 ? 1 : -1;
  return [
    `M ${px} ${py}`,
    `L ${px} ${midY - r}`,
    `Q ${px} ${midY} ${px + sign * r} ${midY}`,
    `L ${cx - sign * r} ${midY}`,
    `Q ${cx} ${midY} ${cx} ${midY + r}`,
    `L ${cx} ${endY}`,
  ].join(" ");
}

function buildWrappedRowPath(
  px: number,
  py: number,
  spineX: number,
  railY: number,
  cx: number,
  cy: number,
): string {
  const trunkY = py + Math.round((V_GAP - 5) * 0.48);
  const endY = cy - 5;
  const r1 = Math.max(
    0,
    Math.min(CORNER_RADIUS, Math.abs(px - spineX) / 2, trunkY - py, railY - trunkY),
  );
  const r2 = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(px - spineX) / 2, (railY - trunkY) / 2));
  const r3 = Math.max(
    0,
    Math.min(
      CORNER_RADIUS,
      Math.abs(cx - spineX) / 2,
      (railY - trunkY) / 2,
      Math.max(0, endY - railY),
    ),
  );
  const dirToSpine = spineX < px ? -1 : 1;
  const dirToChild = cx > spineX ? 1 : -1;

  return [
    `M ${px} ${py}`,
    `L ${px} ${trunkY - r1}`,
    `Q ${px} ${trunkY} ${px + dirToSpine * r1} ${trunkY}`,
    `L ${spineX - dirToSpine * r2} ${trunkY}`,
    `Q ${spineX} ${trunkY} ${spineX} ${trunkY + r2}`,
    `L ${spineX} ${railY - r3}`,
    `Q ${spineX} ${railY} ${spineX + dirToChild * r3} ${railY}`,
    `L ${cx - dirToChild * r3} ${railY}`,
    `Q ${cx} ${railY} ${cx} ${railY + r3}`,
    `L ${cx} ${endY}`,
  ].join(" ");
}

function shouldWrapChildrenAsGrid(node: LiveFlowNode, maxColumns: number): boolean {
  return (
    node.children.length > maxColumns && node.children.every((child) => child.children.length === 0)
  );
}

function computeTreeLayout(
  roots: ReadonlyArray<LiveFlowNode>,
  measuredHeights: ReadonlyMap<string, number>,
  viewportWidth: number,
): TreeLayoutResult {
  if (roots.length === 0) {
    return { nodes: [], edges: [], contentWidth: 0, contentHeight: 0 };
  }

  const maxColumns = maxColumnsForWidth(viewportWidth);
  const subtreeWidths = new Map<string, number>();

  const measureSubtreeWidth = (node: LiveFlowNode): number => {
    const selfWidth = cardWidthForRole(node.role);
    if (node.children.length === 0) {
      subtreeWidths.set(node.id, selfWidth);
      return selfWidth;
    }
    if (shouldWrapChildrenAsGrid(node, maxColumns)) {
      const cols = Math.min(maxColumns, node.children.length);
      const gridCardsWidth = cols * AGENT_WIDTH + H_GAP * Math.max(0, cols - 1);
      const width = Math.max(selfWidth, SPINE_GUTTER + gridCardsWidth);
      subtreeWidths.set(node.id, width);
      return width;
    }
    const childrenSpan =
      node.children.reduce((acc, child) => acc + measureSubtreeWidth(child), 0) +
      H_GAP * Math.max(0, node.children.length - 1);
    const width = Math.max(selfWidth, childrenSpan);
    subtreeWidths.set(node.id, width);
    return width;
  };

  let maxRootSpan = ORCH_WIDTH;
  for (const root of roots) {
    maxRootSpan = Math.max(maxRootSpan, measureSubtreeWidth(root));
  }

  const contentWidth = maxRootSpan + CANVAS_PADDING * 2;
  const centerX = contentWidth / 2;
  const nodes: PositionedNode[] = [];
  const edges: LayoutEdge[] = [];

  const placeNode = (
    node: LiveFlowNode,
    spanCenterX: number,
    topY: number,
  ): {
    readonly maxY: number;
    readonly cardCenterX: number;
  } => {
    const width = cardWidthForRole(node.role);
    const height = measuredHeights.get(node.id) ?? defaultCardHeightForRole(node.role);
    const x = spanCenterX - width / 2;
    nodes.push({ node, x, y: topY, width, height });

    if (node.children.length === 0) {
      return { maxY: topY + height, cardCenterX: spanCenterX };
    }

    const parentBottomX = spanCenterX;
    const parentBottomY = topY + height;

    if (shouldWrapChildrenAsGrid(node, maxColumns)) {
      const cols = Math.min(maxColumns, node.children.length);
      const gridCardsWidth = cols * AGENT_WIDTH + H_GAP * Math.max(0, cols - 1);
      const wrappedSpan = SPINE_GUTTER + gridCardsWidth;
      const blockLeftX = spanCenterX - wrappedSpan / 2;
      const spineX = blockLeftX + SPINE_GUTTER / 2;
      const cardsLeftX = blockLeftX + SPINE_GUTTER;

      let rowTopY = parentBottomY + V_GAP;
      let maxY = parentBottomY;

      for (let start = 0; start < node.children.length; start += cols) {
        const rowChildren = node.children.slice(start, start + cols);
        const rowIndex = start / cols;
        const rowRailY = rowTopY - Math.round(ROW_V_GAP * 0.52);
        let rowMaxHeight = 0;

        for (let col = 0; col < rowChildren.length; col += 1) {
          const child = rowChildren[col];
          if (!child) continue;
          const childWidth = cardWidthForRole(child.role);
          const childHeight = measuredHeights.get(child.id) ?? defaultCardHeightForRole(child.role);
          const childX = cardsLeftX + col * (AGENT_WIDTH + H_GAP) + (AGENT_WIDTH - childWidth) / 2;
          const childCenterX = childX + childWidth / 2;
          nodes.push({
            node: child,
            x: childX,
            y: rowTopY,
            width: childWidth,
            height: childHeight,
          });
          rowMaxHeight = Math.max(rowMaxHeight, childHeight);
          maxY = Math.max(maxY, rowTopY + childHeight);

          edges.push({
            id: `${node.id}->${child.id}`,
            path:
              rowIndex === 0
                ? buildOrthogonalPath(parentBottomX, parentBottomY, childCenterX, rowTopY)
                : buildWrappedRowPath(
                    parentBottomX,
                    parentBottomY,
                    spineX,
                    rowRailY,
                    childCenterX,
                    rowTopY,
                  ),
            tone: edgeToneForNode(child),
          });
        }

        rowTopY += rowMaxHeight + ROW_V_GAP;
      }

      return { maxY, cardCenterX: spanCenterX };
    }

    const totalChildrenSpan =
      node.children.reduce(
        (acc, child) => acc + (subtreeWidths.get(child.id) ?? cardWidthForRole(child.role)),
        0,
      ) +
      H_GAP * Math.max(0, node.children.length - 1);
    let cursorX = spanCenterX - totalChildrenSpan / 2;
    const childTopY = topY + height + V_GAP;
    let maxY = topY + height;

    for (const child of node.children) {
      const childSpan = subtreeWidths.get(child.id) ?? cardWidthForRole(child.role);
      const childCenterX = cursorX + childSpan / 2;
      const placedChild = placeNode(child, childCenterX, childTopY);
      maxY = Math.max(maxY, placedChild.maxY);

      edges.push({
        id: `${node.id}->${child.id}`,
        path: buildOrthogonalPath(parentBottomX, parentBottomY, placedChild.cardCenterX, childTopY),
        tone: edgeToneForNode(child),
      });

      cursorX += childSpan + H_GAP;
    }

    return { maxY, cardCenterX: spanCenterX };
  };

  let cursorY = CANVAS_PADDING;
  for (const root of roots) {
    const placed = placeNode(root, centerX, cursorY);
    cursorY = placed.maxY + TREE_GAP;
  }

  edges.sort((left, right) => EDGE_TONE_ORDER[left.tone] - EDGE_TONE_ORDER[right.tone]);

  const contentHeight = Math.max(0, cursorY - TREE_GAP + CANVAS_PADDING);
  return { nodes, edges, contentWidth, contentHeight };
}

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

function computeFittedTransform(
  layout: TreeLayoutResult,
  viewportSize: { readonly width: number; readonly height: number },
  rightInset: number,
): { readonly zoom: number; readonly pan: { readonly x: number; readonly y: number } } {
  const visibleW = Math.max(240, viewportSize.width - rightInset);
  if (layout.contentWidth === 0 || layout.contentHeight === 0) {
    return { zoom: 1, pan: { x: 0, y: 0 } };
  }
  const availableW = Math.max(220, visibleW - 32);
  const availableH = Math.max(200, viewportSize.height - 84);
  const rawFit = Math.min(1, availableW / layout.contentWidth, availableH / layout.contentHeight);
  const zoom = clampZoom(rawFit);
  const panX = (visibleW - layout.contentWidth * zoom) / 2;
  const panY = Math.max(20, (viewportSize.height - 44 - layout.contentHeight * zoom) / 2);
  return { zoom, pan: { x: panX, y: panY } };
}

function computeRevealDelta(
  target: PositionedNode,
  pan: { readonly x: number; readonly y: number },
  zoom: number,
  viewportSize: { readonly width: number; readonly height: number },
  rightInset: number,
): { readonly dx: number; readonly dy: number } {
  const leftBound = 24;
  const rightBound = Math.max(leftBound + 120, viewportSize.width - rightInset - 24);
  const topBound = 24;
  const bottomBound = Math.max(topBound + 120, viewportSize.height - 76);

  const screenLeft = target.x * zoom + pan.x;
  const screenRight = (target.x + target.width) * zoom + pan.x;
  const screenTop = target.y * zoom + pan.y;
  const screenBottom = (target.y + target.height) * zoom + pan.y;

  let dx = 0;
  if (screenRight > rightBound) {
    dx = rightBound - screenRight;
  }
  if (screenLeft + dx < leftBound) {
    const visibleWidth = rightBound - leftBound;
    const cardScreenWidth = target.width * zoom;
    dx =
      cardScreenWidth <= visibleWidth
        ? leftBound - screenLeft
        : leftBound + (visibleWidth - cardScreenWidth) / 2 - screenLeft;
  }

  let dy = 0;
  if (screenBottom > bottomBound) {
    dy = bottomBound - screenBottom;
  }
  if (screenTop + dy < topBound) {
    dy = topBound - screenTop;
  }

  return { dx, dy };
}

interface TreeNavEntry {
  readonly node: LiveFlowNode;
  readonly parent: LiveFlowNode | null;
  readonly prevSibling: LiveFlowNode | null;
  readonly nextSibling: LiveFlowNode | null;
  readonly firstChild: LiveFlowNode | null;
}

function buildNavigationMap(roots: ReadonlyArray<LiveFlowNode>): ReadonlyMap<string, TreeNavEntry> {
  const map = new Map<string, TreeNavEntry>();
  const walk = (nodes: ReadonlyArray<LiveFlowNode>, parent: LiveFlowNode | null) => {
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      if (!node) continue;
      map.set(node.id, {
        node,
        parent,
        prevSibling: index > 0 ? (nodes[index - 1] ?? null) : null,
        nextSibling: index + 1 < nodes.length ? (nodes[index + 1] ?? null) : null,
        firstChild: node.children[0] ?? null,
      });
      if (node.children.length > 0) {
        walk(node.children, node);
      }
    }
  };
  walk(roots, null);
  return map;
}

function CardToolSkillFooter({
  node,
  showRunTag,
}: {
  readonly node: LiveFlowNode;
  readonly showRunTag: boolean;
}) {
  const toolCount = node.toolCalls.length;
  const skillCount = node.usedSkills.length;
  const firstSkill = node.usedSkills[0];
  const renderRunTag = showRunTag && (!node.inLatestRun || node.role === "subagent");
  if (!renderRunTag && toolCount === 0 && skillCount === 0) {
    return null;
  }

  return (
    <div
      data-live-flow-card-telemetry
      className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-2xs text-live-flow-subtle"
    >
      {renderRunTag ? (
        !node.inLatestRun ? (
          <span
            data-live-flow-run-tag="inactive"
            className="inline-flex shrink-0 items-center rounded-full bg-live-flow-inactive-bg px-2 py-0.5 text-3xs font-medium text-live-flow-inactive-fg"
          >
            {node.status === "failed" ? <T>Earlier run · Failed</T> : <T>Earlier run</T>}
          </span>
        ) : (
          <span
            data-live-flow-run-tag="active"
            className={cn(
              "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-3xs font-medium",
              isFlowStatusActive(node.status)
                ? "bg-live-flow-working-bg text-live-flow-working-fg"
                : node.status === "failed"
                  ? "bg-live-flow-failed-bg text-live-flow-failed-fg"
                  : "bg-live-flow-done-bg text-live-flow-done-fg",
            )}
          >
            <T>Active in run</T>
          </span>
        )
      ) : null}
      {toolCount > 0 ? (
        <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
          <Wrench className="size-3 shrink-0" aria-hidden />
          {toolCount === 1 ? (
            <T>1 tool</T>
          ) : (
            <T>
              <Var>{toolCount}</Var> tools
            </T>
          )}
        </span>
      ) : null}
      {skillCount > 0 ? (
        <span className="inline-flex min-w-0 items-center gap-1">
          <Box className="size-3 shrink-0" aria-hidden />
          <span className="truncate">
            {skillCount === 1 && firstSkill ? (
              firstSkill.name
            ) : (
              <T>
                <Var>{skillCount}</Var> skills
              </T>
            )}
          </span>
        </span>
      ) : null}
    </div>
  );
}

export interface LiveFlowCanvasProps {
  readonly roots: ReadonlyArray<LiveFlowNode>;
  readonly selectedNodeId: string | null;
  readonly demoEnabled: boolean;
  readonly rightInset?: number;
  readonly onSelectNode: (node: LiveFlowNode) => void;
  readonly onEnableDemo: () => void;
  readonly onBackgroundClick?: () => void;
}

export function LiveFlowCanvas({
  roots,
  selectedNodeId,
  demoEnabled,
  rightInset = 0,
  onSelectNode,
  onEnableDemo,
  onBackgroundClick,
}: LiveFlowCanvasProps) {
  const gt = useGT();
  const markerPrefix = useId().replace(/:/gu, "");
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const cardElementsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);

  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(
    DEFAULT_VIEWPORT,
  );
  const [measuredHeights, setMeasuredHeights] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  );
  const [userTransform, setUserTransform] = useState<{
    zoom: number | null;
    pan: { x: number; y: number } | null;
  }>({ zoom: null, pan: null });

  const layout = computeTreeLayout(roots, measuredHeights, viewportSize.width);
  const fittedTransform = computeFittedTransform(layout, viewportSize, rightInset);
  const activeZoom = userTransform.zoom ?? fittedTransform.zoom;
  const activePan = userTransform.pan ?? fittedTransform.pan;
  const hasRoots = roots.length > 0;

  const liveTransformRef = useRef({
    zoom: activeZoom,
    pan: activePan,
    viewportSize,
    rightInset,
    nodes: layout.nodes,
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors latest zoom/pan/layout into a ref for the passive: false wheel listener without rebinding listeners every frame
  useEffect(() => {
    liveTransformRef.current = {
      zoom: activeZoom,
      pan: activePan,
      viewportSize,
      rightInset,
      nodes: layout.nodes,
    };
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observes rendered viewport and card dimensions via observeResize to anchor SVG connectors
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || roots.length === 0) return;

    const updateDimensions = () => {
      const rect = viewport.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize((prev) =>
          Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height },
        );
      }
      setMeasuredHeights((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const [id, element] of cardElementsRef.current.entries()) {
          const measured = Math.round(element.offsetHeight);
          if (measured > 0 && next.get(id) !== measured) {
            next.set(id, measured);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };

    updateDimensions();
    const observedElements: Element[] = [viewport, ...cardElementsRef.current.values()];
    return observeResize(observedElements, updateDimensions);
  }, [roots]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- attaches native passive: false wheel listener for cursor-centered canvas zoom and pan
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !hasRoots) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const live = liveTransformRef.current;
      if (event.ctrlKey || event.metaKey) {
        const rect = viewport.getBoundingClientRect();
        const cursorX = event.clientX - rect.left;
        const cursorY = event.clientY - rect.top;
        const factor = Math.exp(-event.deltaY * 0.004);
        setUserTransform((prev) => {
          const curZoom = prev.zoom ?? live.zoom;
          const curPan = prev.pan ?? live.pan;
          const nextZoom = clampZoom(curZoom * factor);
          if (nextZoom === curZoom) return prev;
          const worldX = (cursorX - curPan.x) / curZoom;
          const worldY = (cursorY - curPan.y) / curZoom;
          return {
            zoom: nextZoom,
            pan: {
              x: cursorX - worldX * nextZoom,
              y: cursorY - worldY * nextZoom,
            },
          };
        });
        return;
      }
      setUserTransform((prev) => {
        const curZoom = prev.zoom ?? live.zoom;
        const curPan = prev.pan ?? live.pan;
        return {
          zoom: curZoom,
          pan: {
            x: curPan.x - event.deltaX,
            y: curPan.y - event.deltaY,
          },
        };
      });
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", onWheel);
    };
  }, [hasRoots]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps selected card visible beside the slide-over drawer
  useEffect(() => {
    if (!selectedNodeId) return;
    const live = liveTransformRef.current;
    const target = live.nodes.find((item) => item.node.id === selectedNodeId);
    if (!target) return;
    const { dx, dy } = computeRevealDelta(
      target,
      live.pan,
      live.zoom,
      live.viewportSize,
      rightInset,
    );
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    setUserTransform({
      zoom: live.zoom,
      pan: { x: live.pan.x + dx, y: live.pan.y + dy },
    });
  }, [selectedNodeId, rightInset]);

  const visibleW = Math.max(240, viewportSize.width - rightInset);

  const panNodeIntoView = (nodeId: string, inset: number) => {
    const target = layout.nodes.find((item) => item.node.id === nodeId);
    if (!target) return;
    const { dx, dy } = computeRevealDelta(target, activePan, activeZoom, viewportSize, inset);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    setUserTransform({
      zoom: activeZoom,
      pan: { x: activePan.x + dx, y: activePan.y + dy },
    });
  };

  const adjustZoom = (delta: number) => {
    const nextZoom = clampZoom(activeZoom + delta);
    if (nextZoom === activeZoom) return;
    const centerX = visibleW / 2;
    const centerY = viewportSize.height / 2;
    const worldX = (centerX - activePan.x) / activeZoom;
    const worldY = (centerY - activePan.y) / activeZoom;
    setUserTransform({
      zoom: nextZoom,
      pan: {
        x: centerX - worldX * nextZoom,
        y: centerY - worldY * nextZoom,
      },
    });
  };

  const resetViewport = () => {
    setUserTransform({ zoom: null, pan: null });
  };

  const zoomToActualSize = () => {
    const target = layout.nodes.find((item) => item.node.id === selectedNodeId) ?? layout.nodes[0];
    if (!target) {
      setUserTransform({ zoom: 1, pan: null });
      return;
    }
    const targetCenterX = target.x + target.width / 2;
    const targetCenterY = target.y + target.height / 2;
    setUserTransform({
      zoom: 1,
      pan: {
        x: visibleW / 2 - targetCenterX,
        y: (viewportSize.height - 44) / 2 - targetCenterY,
      },
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-live-flow-interactive]") !== null) {
      return;
    }
    dragStateRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPanX: activePan.x,
      startPanY: activePan.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) > 3) {
      drag.moved = true;
    }
    setUserTransform({
      zoom: activeZoom,
      pan: {
        x: drag.startPanX + dx,
        y: drag.startPanY + dy,
      },
    });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) {
      onBackgroundClick?.();
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleCardClick = (event: ReactMouseEvent<HTMLButtonElement>, node: LiveFlowNode) => {
    event.stopPropagation();
    onSelectNode(node);
    panNodeIntoView(node.id, Math.max(rightInset, 336));
  };

  const navigationMap = buildNavigationMap(roots);

  const handleCardKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, node: LiveFlowNode) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onBackgroundClick?.();
      return;
    }
    const entry = navigationMap.get(node.id);
    if (!entry) return;
    let nextNode: LiveFlowNode | null = null;
    switch (event.key) {
      case "ArrowUp":
        nextNode = entry.parent;
        break;
      case "ArrowDown":
        nextNode = entry.firstChild;
        break;
      case "ArrowLeft":
        nextNode = entry.prevSibling;
        break;
      case "ArrowRight":
        nextNode = entry.nextSibling;
        break;
      default:
        return;
    }
    if (!nextNode) return;
    event.preventDefault();
    event.stopPropagation();
    const element = cardElementsRef.current.get(nextNode.id);
    element?.focus();
    onSelectNode(nextNode);
    panNodeIntoView(nextNode.id, Math.max(rightInset, 336));
  };

  if (roots.length === 0) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center bg-live-flow-canvas px-6 text-center">
        <p className="text-sm font-medium text-live-flow-text">
          <T>No agent flows in this workspace yet</T>
        </p>
        <p className="mt-1 max-w-xs text-xs text-live-flow-muted">
          <T>Start a prompt or delegate work to see orchestrators and subagents flow live.</T>
        </p>
        <button
          type="button"
          onClick={onEnableDemo}
          className="mt-4 cursor-pointer rounded-full border border-live-flow-border bg-live-flow-card px-3.5 py-1.5 text-xs font-medium text-live-flow-text transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
        >
          <T>Preview with Demo</T>
        </button>
      </div>
    );
  }

  const zoomPercent = Math.round(activeZoom * 100);
  const markerInactive = `${markerPrefix}-arr-inactive`;
  const markerIdle = `${markerPrefix}-arr-idle`;
  const markerActive = `${markerPrefix}-arr-active`;
  const markerNeeds = `${markerPrefix}-arr-needs`;
  const markerFailed = `${markerPrefix}-arr-failed`;
  const hasInactiveNodes = layout.nodes.some((item) => !item.node.inLatestRun);

  const hasOffscreenNodes = layout.nodes.some((item) => {
    const left = item.x * activeZoom + activePan.x;
    const right = (item.x + item.width) * activeZoom + activePan.x;
    const top = item.y * activeZoom + activePan.y;
    const bottom = (item.y + item.height) * activeZoom + activePan.y;
    return left < 8 || right > visibleW - 8 || top < 8 || bottom > viewportSize.height - 8;
  });

  return (
    <div
      ref={viewportRef}
      data-live-flow-canvas
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      className="relative flex-1 touch-none cursor-grab overflow-hidden bg-live-flow-canvas select-none active:cursor-grabbing"
    >
      <div
        className="origin-top-left"
        style={{
          width: layout.contentWidth,
          height: layout.contentHeight,
          transform: `translate3d(${activePan.x}px, ${activePan.y}px, 0) scale(${activeZoom})`,
        }}
      >
        <svg
          width={layout.contentWidth}
          height={layout.contentHeight}
          className="pointer-events-none absolute inset-0 overflow-visible"
          aria-hidden
        >
          <defs>
            <marker
              id={markerInactive}
              markerWidth={7}
              markerHeight={7}
              refX={5.5}
              refY={3.5}
              orient="auto"
            >
              <path d="M0,0.8 L5.8,3.5 L0,6.2 z" className="fill-live-flow-edge/50" />
            </marker>
            <marker
              id={markerIdle}
              markerWidth={7}
              markerHeight={7}
              refX={5.5}
              refY={3.5}
              orient="auto"
            >
              <path d="M0,0.8 L5.8,3.5 L0,6.2 z" className="fill-live-flow-edge" />
            </marker>
            <marker
              id={markerActive}
              markerWidth={7}
              markerHeight={7}
              refX={5.5}
              refY={3.5}
              orient="auto"
            >
              <path d="M0,0.8 L5.8,3.5 L0,6.2 z" className="fill-live-flow-edge-active" />
            </marker>
            <marker
              id={markerNeeds}
              markerWidth={7}
              markerHeight={7}
              refX={5.5}
              refY={3.5}
              orient="auto"
            >
              <path d="M0,0.8 L5.8,3.5 L0,6.2 z" className="fill-live-flow-needs-fg" />
            </marker>
            <marker
              id={markerFailed}
              markerWidth={7}
              markerHeight={7}
              refX={5.5}
              refY={3.5}
              orient="auto"
            >
              <path d="M0,0.8 L5.8,3.5 L0,6.2 z" className="fill-live-flow-failed-fg" />
            </marker>
          </defs>

          {layout.edges.map((edge) => {
            const markerId =
              edge.tone === "inactive"
                ? markerInactive
                : edge.tone === "needs"
                  ? markerNeeds
                  : edge.tone === "failed"
                    ? markerFailed
                    : edge.tone === "active"
                      ? markerActive
                      : markerIdle;
            const strokeClass =
              edge.tone === "inactive"
                ? "stroke-live-flow-edge/45"
                : edge.tone === "needs"
                  ? "stroke-live-flow-needs-fg/85"
                  : edge.tone === "failed"
                    ? "stroke-live-flow-failed-fg/80"
                    : edge.tone === "active"
                      ? "stroke-live-flow-edge-active/80"
                      : "stroke-live-flow-edge";
            const strokeWidth =
              edge.tone === "inactive"
                ? 1.35
                : edge.tone === "needs"
                  ? 1.75
                  : edge.tone === "idle"
                    ? 1.5
                    : 1.65;

            return (
              <path
                key={edge.id}
                d={edge.path}
                fill="none"
                strokeWidth={strokeWidth}
                strokeDasharray={edge.tone === "inactive" ? "5 4" : undefined}
                strokeLinecap="round"
                markerEnd={`url(#${markerId})`}
                className={strokeClass}
              />
            );
          })}
        </svg>

        {layout.nodes.map(({ node, x, y, width }) => {
          const isSelected = selectedNodeId === node.id;
          const isInactive = !node.inLatestRun;
          const borderClass = isInactive
            ? "border-dashed border-live-flow-border"
            : node.status === "working"
              ? "border-live-flow-edge-active/35"
              : node.status === "needs_you"
                ? "border-live-flow-needs-fg/55"
                : node.status === "failed"
                  ? "border-live-flow-failed-fg/55"
                  : "border-live-flow-border";

          if (node.role === "orchestrator") {
            const hasLatestRunChildren = node.children.some((child) => child.inLatestRun);
            const showSoloAction = !hasLatestRunChildren && node.currentAction !== null;
            const showThreadEyebrow =
              !demoEnabled &&
              node.title.trim().toLowerCase() !== node.modelLabel.trim().toLowerCase();

            return (
              <button
                key={node.id}
                type="button"
                data-live-flow-interactive
                data-live-flow-node={node.id}
                ref={(element) => {
                  if (element) {
                    cardElementsRef.current.set(node.id, element);
                  } else {
                    cardElementsRef.current.delete(node.id);
                  }
                }}
                onClick={(event) => handleCardClick(event, node)}
                onFocus={() => panNodeIntoView(node.id, rightInset)}
                onKeyDown={(event) => handleCardKeyDown(event, node)}
                style={{ left: x, top: y, width }}
                className={cn(
                  "absolute flex cursor-pointer flex-col rounded-2xl border bg-live-flow-card px-5 py-4 text-left transition-colors hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                  borderClass,
                  isSelected && "ring-1 ring-live-flow-border-hover border-live-flow-border-hover",
                )}
              >
                <div className="flex items-center gap-4">
                  <LiveFlowRoleBadge role="orchestrator" size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs leading-tight text-live-flow-muted">
                      {showThreadEyebrow ? (
                        <T>
                          Orchestrator · <Var>{node.title}</Var>
                        </T>
                      ) : (
                        <T>Orchestrator</T>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-lg font-semibold leading-tight text-live-flow-text">
                      {node.modelLabel}
                    </div>
                  </div>
                  <LiveFlowStatusPill status={node.status} />
                </div>

                {showSoloAction && node.currentAction ? (
                  <>
                    <div className="my-3 h-px w-full bg-live-flow-border" />
                    <div className="flex items-center gap-2 text-xs text-live-flow-muted">
                      <LiveFlowActionIcon
                        kind={node.currentAction.kind}
                        className="size-3.5 shrink-0"
                      />
                      <span className="truncate">{node.currentAction.text}</span>
                    </div>
                  </>
                ) : null}

                <CardToolSkillFooter node={node} showRunTag={false} />
              </button>
            );
          }

          const workerSubtitle = node.effortLabel ? (
            <T>
              <Var>{node.modelLabel}</Var> · <Var>{node.effortLabel}</Var>
            </T>
          ) : (
            <T>
              <Var>{node.modelLabel}</Var> · <Var>{node.providerLabel}</Var>
            </T>
          );
          const taskDescription =
            node.currentAction?.text ?? node.resultSummary ?? node.prompt ?? gt("Completed");

          return (
            <button
              key={node.id}
              type="button"
              data-live-flow-interactive
              data-live-flow-node={node.id}
              data-live-flow-inactive={isInactive ? "true" : undefined}
              ref={(element) => {
                if (element) {
                  cardElementsRef.current.set(node.id, element);
                } else {
                  cardElementsRef.current.delete(node.id);
                }
              }}
              onClick={(event) => handleCardClick(event, node)}
              onFocus={() => panNodeIntoView(node.id, rightInset)}
              onKeyDown={(event) => handleCardKeyDown(event, node)}
              style={{ left: x, top: y, width }}
              className={cn(
                "absolute flex cursor-pointer flex-col rounded-2xl border bg-live-flow-card px-4.5 py-4 text-left transition-[border-color,opacity] hover:border-live-flow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active",
                borderClass,
                isInactive && !isSelected && "opacity-60 hover:opacity-95",
                isSelected && "ring-1 ring-live-flow-border-hover border-live-flow-border-hover",
              )}
            >
              <div className="flex items-center gap-3">
                <LiveFlowRoleBadge role="subagent" size="md" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-semibold leading-tight text-live-flow-text">
                    {node.agentBadgeLabel ?? node.title}
                  </div>
                  <div className="mt-0.5 truncate text-xs leading-tight text-live-flow-muted">
                    {workerSubtitle}
                  </div>
                </div>
                <LiveFlowStatusPill status={node.status} inactive={isInactive} />
              </div>

              <div className="my-3.5 h-px w-full bg-live-flow-border" />

              <div className="flex flex-col gap-1">
                <div className="line-clamp-1 text-sm font-semibold leading-snug text-live-flow-text">
                  {node.title}
                </div>
                <div className="line-clamp-2 text-xs leading-relaxed text-live-flow-muted">
                  {taskDescription}
                </div>
              </div>

              <CardToolSkillFooter node={node} showRunTag={hasInactiveNodes} />
            </button>
          );
        })}
      </div>

      {/* Centered floating bottom zoom pill: [ ⛶ | − 100% + ] */}
      <div
        data-live-flow-interactive
        className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-live-flow-border bg-live-flow-card/95 px-2 py-1 shadow-xs backdrop-blur-xs"
      >
        <button
          type="button"
          aria-label={gt("Fit diagram")}
          onClick={resetViewport}
          className="relative flex size-7 cursor-pointer items-center justify-center rounded-full text-live-flow-secondary transition-colors hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
        >
          <Scan className="size-3.5" />
          {hasOffscreenNodes ? (
            <span
              aria-hidden
              className="absolute top-1 right-1 size-1.5 rounded-full bg-live-flow-working-fg"
            />
          ) : null}
        </button>
        <span className="mx-0.5 h-3.5 w-px bg-live-flow-border" aria-hidden />
        <button
          type="button"
          aria-label={gt("Zoom out")}
          onClick={() => adjustZoom(-ZOOM_STEP)}
          disabled={activeZoom <= MIN_ZOOM}
          className="flex size-7 cursor-pointer items-center justify-center rounded-full text-live-flow-secondary transition-colors hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active disabled:cursor-default disabled:opacity-40"
        >
          <Minus className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={gt("Reset zoom")}
          onClick={zoomToActualSize}
          className="min-w-12 cursor-pointer rounded-full px-2 py-1 text-center text-xs font-medium tabular-nums text-live-flow-text transition-colors hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active"
        >
          <T>
            <Var>{zoomPercent}</Var>%
          </T>
        </button>
        <button
          type="button"
          aria-label={gt("Zoom in")}
          onClick={() => adjustZoom(ZOOM_STEP)}
          disabled={activeZoom >= MAX_ZOOM}
          className="flex size-7 cursor-pointer items-center justify-center rounded-full text-live-flow-secondary transition-colors hover:bg-live-flow-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-live-flow-edge-active disabled:cursor-default disabled:opacity-40"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
