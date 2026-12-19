import { Check, X } from "lucide-react";
import { cn } from "@mcpjam/design-system/cn";
import { formatCompactNumber } from "@/components/evals/metric-strip-data";
import type { LiveCellState, LiveLane } from "./local-live-model";
import { harnessDisplayName } from "./suite-local-harness-prefs";

/** Shared by the header row and each lane so the columns line up. */
export const LANE_GRID =
  "grid grid-cols-[10rem_minmax(15.5rem,1fr)_11rem_5rem_4.5rem_3.5rem] items-center gap-3 px-4";

export const formatClock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

const CELL: Record<LiveCellState, string> = {
  passed: "bg-success text-success-foreground",
  failed: "bg-destructive text-destructive-foreground",
  errored: "bg-destructive text-destructive-foreground",
  // Outlined, so it never reads as a filled failure in skins where both are warm.
  running: "border-2 border-primary bg-primary/15 motion-safe:animate-pulse",
  queued: "border border-border bg-card",
};

export function Cell({ state }: { state: LiveCellState }) {
  return (
    <span
      data-state={state}
      className={cn("flex size-4 items-center justify-center", CELL[state])}
    >
      {state === "passed" ? <Check className="size-3" strokeWidth={3} /> : null}
      {state === "failed" ? <X className="size-3" strokeWidth={3} /> : null}
      {state === "errored" ? (
        <span className="text-[10px] font-bold leading-none">!</span>
      ) : null}
    </span>
  );
}

const LEGEND: LiveCellState[] = [
  "passed",
  "failed",
  "errored",
  "running",
  "queued",
];

/** What each cell means, under the lanes. */
export function CellLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-xs text-muted-foreground">
      {LEGEND.map((state) => (
        <li key={state} className="flex items-center gap-1.5">
          <Cell state={state} />
          {state}
        </li>
      ))}
    </ul>
  );
}

function nowText(lane: LiveLane): { main: string; detail: string } {
  const [first, ...rest] = lane.running;
  if (first) {
    return {
      main: `Case ${first.caseNumber} · iteration ${first.iteration}`,
      detail:
        rest.length > 0 ? `${first.title} · +${rest.length} more` : first.title,
    };
  }
  if (lane.status === "running") return { main: "Starting", detail: "" };
  if (lane.status === "stopped") return { main: "Stopped", detail: "" };
  if (lane.status === "errored") return { main: "Failed", detail: "" };
  return { main: "Done", detail: "" };
}

export function LocalLiveLane({
  lane,
  selected,
  onSelect,
}: {
  lane: LiveLane;
  selected: boolean;
  onSelect: () => void;
}) {
  const now = nowText(lane);
  const cellsLabel = lane.cases
    .map((c, i) => `Case ${i + 1} ${c.title}: ${c.cells.join(", ")}.`)
    .join(" ");
  return (
    <button
      type="button"
      data-slot="run-row"
      data-state={selected ? "selected" : undefined}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        LANE_GRID,
        "w-full border-b border-border py-3 text-left text-sm transition-colors hover:bg-muted/50",
        selected && "bg-accent shadow-[inset_2px_0_0_var(--primary)]",
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">
          {harnessDisplayName(lane.harnessId)}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {lane.model ?? "default model"}
        </span>
      </span>
      <span
        role="img"
        className="flex flex-wrap items-center gap-2.5"
        aria-label={cellsLabel}
      >
        {lane.cases.map((c) => (
          <span key={c.caseId} title={c.title} className="flex gap-[3px]">
            {c.cells.map((state, i) => (
              <Cell key={i} state={state} />
            ))}
          </span>
        ))}
      </span>
      <span className="flex min-w-0 flex-col">
        <span
          className={cn(
            "font-medium",
            lane.status === "running" ? "text-primary" : "text-foreground",
            lane.status === "done" && "text-success",
          )}
        >
          {now.main}
        </span>
        {now.detail ? (
          <span className="truncate text-xs text-muted-foreground">
            {now.detail}
          </span>
        ) : null}
      </span>
      <span className="font-mono text-xs">
        <span className="text-success">{lane.passed} ✓</span>{" "}
        <span className="text-destructive">{lane.failed} ✗</span>
      </span>
      <span className="font-mono text-xs">
        {formatCompactNumber(lane.tokens)}
      </span>
      <span className="font-mono text-xs">{formatClock(lane.elapsedMs)}</span>
    </button>
  );
}
