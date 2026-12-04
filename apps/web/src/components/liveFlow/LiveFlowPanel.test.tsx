import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("gt-react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("gt-react")>();
  return {
    ...actual,
    T: ({ children }: { readonly children?: ReactNode }) => children,
    Var: ({ children }: { readonly children?: ReactNode }) => children,
    useGT: () => (text: string) => text,
    useMessages: () => (text: string) => text,
  };
});

import { LiveFlowCanvas } from "./LiveFlowCanvas";
import { LiveFlowTimeline } from "./LiveFlowTimeline";
import { LiveFlowToolsView } from "./LiveFlowToolsView";
import { buildDemoLiveFlowGraph } from "./liveFlowModel";

describe("LiveFlowCanvas & LiveFlowTimeline SSR unit render", () => {
  it("renders Orchestrator Neon card, Agent 01/02/03 cards with model & effort, rounded trunk arrows, and zoom pill", () => {
    const t0 = buildDemoLiveFlowGraph(0, "Acme Workspace");
    const html = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={t0.roots}
        selectedNodeId={null}
        demoEnabled={true}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );

    expect(html).toContain("Orchestrator");
    expect(html).toContain("Neon");
    expect(html).toContain("Agent 01");
    expect(html).toContain("Agent 02");
    expect(html).toContain("Agent 03");
    expect(html).toContain("GPT-6.2 Sol · High");
    expect(html).toContain("GPT-6.2 Sol · Extra high");
    expect(html).toContain("GPT-6.1 Terra · Max");
    expect(html).toContain("API health monitor");
    expect(html).toContain("Spec alignment review");
    expect(html).toContain("Desktop build &amp; tests");
    expect(html).toContain("Running");
    expect(html).toContain("Done");
    expect(html).toContain('marker-end="url(#');
    expect(html).toContain("<marker");
    expect(html).not.toContain("<animateMotion");
    expect(html).toContain("motion-safe:animate-status-pulse");
    expect(html).toContain('aria-label="Fit diagram"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('aria-label="Reset zoom"');
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toMatch(/>\d+%</);

    const t3 = buildDemoLiveFlowGraph(3, "Acme Workspace");
    const doneHtml = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={t3.roots}
        selectedNodeId={null}
        demoEnabled={true}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );

    expect(doneHtml).toContain("Done");
    expect(doneHtml).not.toContain("<animateMotion");
  });

  it("wraps 6 leaf workers into 2 grid rows with edge markers for needs_you and failed states", () => {
    const baseRoot = buildDemoLiveFlowGraph(0, "Acme Workspace").roots[0]!;
    const sixChildren = [0, 1, 2, 3, 4, 5].map((idx) => ({
      ...baseRoot.children[idx % baseRoot.children.length]!,
      id: `worker-${idx + 1}`,
      agentBadgeLabel: `Agent 0${idx + 1}`,
      title: `Task ${idx + 1}`,
      status:
        idx === 1 ? ("needs_you" as const) : idx === 2 ? ("failed" as const) : ("working" as const),
    }));
    const wrappedHtml = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={[{ ...baseRoot, children: sixChildren }]}
        selectedNodeId={null}
        demoEnabled={true}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );

    const topMatches = [
      ...wrappedHtml.matchAll(/data-live-flow-node="worker-\d+"[^>]*style="[^"]*top:(\d+)px/gu),
    ].map((m) => m[1]);
    expect(new Set(topMatches).size).toBe(2);
    expect(wrappedHtml).toContain("arr-needs");
    expect(wrappedHtml).toContain("arr-failed");
    expect(wrappedHtml).not.toContain("<animateMotion");
  });

  it("renders horizontal swimlanes in Timeline mode with clean model subtitles and empty state", () => {
    const demoGraph = buildDemoLiveFlowGraph(2, "Acme Workspace");
    const timelineHtml = renderToStaticMarkup(
      <LiveFlowTimeline
        roots={demoGraph.roots}
        selectedNodeId="demo:child-1"
        nowMs={1_764_000_120_000}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );

    expect(timelineHtml).toContain("data-live-flow-timeline");
    expect(timelineHtml).toContain("Neon");
    expect(timelineHtml).toContain("API health monitor");
    expect(timelineHtml).toContain("GPT-6.2 Sol · High");

    const emptyHtml = renderToStaticMarkup(
      <LiveFlowTimeline
        roots={[]}
        selectedNodeId={null}
        nowMs={1_764_000_120_000}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );

    expect(emptyHtml).toContain("Preview with Demo");
  });

  it("renders quiet card tool/skill footers only when present and renders collapsed expandable rows in LiveFlowToolsView", () => {
    const demoRoot = buildDemoLiveFlowGraph(0, "Acme Workspace").roots[0]!;

    const canvasHtml = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={[demoRoot]}
        selectedNodeId={null}
        demoEnabled={true}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );
    expect(canvasHtml).toContain("data-live-flow-card-telemetry");
    expect(canvasHtml).toContain("3 tools");
    expect(canvasHtml).toContain("kit-implement");

    const silentRoot = {
      ...demoRoot,
      toolCalls: [],
      usedSkills: [],
      children: demoRoot.children.map((child) => ({ ...child, toolCalls: [], usedSkills: [] })),
    };
    const silentCanvasHtml = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={[silentRoot]}
        selectedNodeId={null}
        demoEnabled={true}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );
    expect(silentCanvasHtml).not.toContain("data-live-flow-card-telemetry");

    const toolsHtml = renderToStaticMarkup(
      <LiveFlowToolsView
        items={demoRoot.toolCalls.map((call) => ({ call }))}
        skills={demoRoot.usedSkills}
        scopeLabel="Neon Release"
        categoryFilter="all"
        onCategoryFilterChange={() => {}}
      />,
    );
    expect(toolsHtml).toContain("data-live-flow-tools-view");
    expect(toolsHtml).toContain("Skills used");
    expect(toolsHtml).toContain("kit-design");
    expect(toolsHtml).toContain("All (3)");
    expect(toolsHtml).toContain('aria-expanded="false"');
    expect(toolsHtml).not.toContain("Dispatched 3 parallel workers cleanly.");
  });

  it("renders Inactive and Active in run tags, dashed edges, and solo orchestrator actions when earlier-turn agents exist", () => {
    const demoRoot = buildDemoLiveFlowGraph(0, "Acme Workspace").roots[0]!;
    const activeChild = { ...demoRoot.children[0]!, inLatestRun: true, status: "working" as const };
    const inactiveDoneChild = {
      ...demoRoot.children[1]!,
      inLatestRun: false,
      status: "done" as const,
      currentAction: null,
    };
    const inactiveFailedChild = {
      ...demoRoot.children[2]!,
      inLatestRun: false,
      status: "failed" as const,
      currentAction: null,
    };
    const mixedRoot = {
      ...demoRoot,
      children: [activeChild, inactiveDoneChild, inactiveFailedChild],
    };

    const canvasHtml = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={[mixedRoot]}
        selectedNodeId={null}
        demoEnabled={false}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );

    expect(canvasHtml).toContain("Inactive");
    expect(canvasHtml).toContain("Active in run");
    expect(canvasHtml).toContain("Earlier run");
    expect(canvasHtml).toContain("Earlier run · Failed");
    expect(canvasHtml).toContain('data-live-flow-inactive="true"');
    expect(canvasHtml).toContain('stroke-dasharray="5 4"');
    expect(canvasHtml).toContain("arr-inactive");

    // When ALL children are inactive, the orchestrator card displays its solo currentAction
    const soloRootWithInactiveChildren = {
      ...demoRoot,
      currentAction: { text: "Answering directly without subagents", kind: "plan" as const },
      children: [inactiveDoneChild],
    };
    const soloCanvasHtml = renderToStaticMarkup(
      <LiveFlowCanvas
        roots={[soloRootWithInactiveChildren]}
        selectedNodeId={null}
        demoEnabled={false}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );
    expect(soloCanvasHtml).toContain("Answering directly without subagents");

    const timelineHtml = renderToStaticMarkup(
      <LiveFlowTimeline
        roots={[mixedRoot]}
        selectedNodeId={null}
        nowMs={1_764_000_120_000}
        onSelectNode={() => {}}
        onEnableDemo={() => {}}
      />,
    );
    expect(timelineHtml).toContain("Inactive");
    expect(timelineHtml).toContain("Active in run");
    expect(timelineHtml).toContain("Earlier run");
    expect(timelineHtml).toContain('data-live-flow-inactive="true"');
  });
});
