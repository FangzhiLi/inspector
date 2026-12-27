import { Check, X } from "lucide-react";
import { cn } from "@mcpjam/design-system/cn";
import { formatCompactNumber } from "@/components/evals/metric-strip-data";
import {
  countsText,
  type LiveCellState,
  type LiveLane,
} from "./local-live-model";
import { harnessDisplayName } from "./suite-local-harness-prefs";

/** Shared by the header row and each lane so the columns line up. */
export const LANE_GRID =
  "grid grid-cols-[9rem_minmax(9.5rem,1fr)_11rem_6rem_4.5rem_3.5rem] items-center gap-3 px-4";

/** Shared by the legend and the log's button, so their rules line up. */
export const FOOT = "flex min-h-14 shrink-0 items-center border-t border-border";

export const formatClock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

// A cell that just got its result pops once.
const SETTLED =
  "motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-200";

const CELL: Record<LiveCellState, string> = {
  passed: `bg-success text-success-foreground ${SETTLED}`,
  failed: `bg-destructive text-destructive-foreground ${SETTLED}`,
  // Gray like Suite Health's Error: nothing was graded, so it is not a failure.
  errored: `bg-muted-foreground/30 text-foreground ${SETTLED}`,
  running: "bg-pending motion-safe:animate-pulse",
  queued: "border border-input bg-card",
  "not run": "border border-dashed border-muted-foreground/60",
};

export function Cell({
  state,
  title,
}: {
  state: LiveCellState;
  title?: string;
}) {
  return (
    <span
      data-state={state}
      title={title}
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
export function CellLegend({ withNotRun }: { withNotRun: boolean }) {
  const states: LiveCellState[] = withNotRun ? [...LEGEND, "not run"] : LEGEND;
  return (
    <ul
      className={cn(
        FOOT,
        "flex-wrap gap-x-4 gap-y-1 px-4 py-2.5 text-xs text-muted-foreground",
      )}
    >
      {states.map((state) => (
        <li key={state} className="flex items-center gap-1.5">
          <Cell state={state} />
          {state}
        </li>
      ))}
    </ul>
  );
}

const joined = (...parts: (string | false)[]) =>
  parts.filter(Boolean).join(" · ");

function laneStatus(lane: LiveLane): {
  main: string;
  detail: string;
  tone: string;
} {
  const tone = "text-foreground";
  if (lane.stopping) {
    return {
      main: "Stopping",
      detail: joined(
        lane.running > 0 && `Finishing ${lane.running}`,
        lane.notRun > 0 && `${lane.notRun} won't run`,
      ),
      tone,
    };
  }
  if (lane.status === "running") {
    return {
      main: lane.running > 0 ? `${lane.running} running` : "Starting",
      detail: lane.queued > 0 ? `${lane.queued} queued` : "",
      tone,
    };
  }
  if (lane.status === "stopped") {
    return {
      main: "Stopped",
      detail: lane.notRun > 0 ? `${lane.notRun} not run` : "",
      tone,
    };
  }
  if (lane.status === "errored" || lane.errored === lane.total) {
    return { main: "Errored", detail: "", tone: "text-destructive" };
  }
  return {
    main: "Done",
    detail: "",
    tone: lane.passed === lane.total ? "text-success" : tone,
  };
}

/** Why a client errored, under its row, so it shows without opening the log. */
function LaneProblem({
  name,
  problem,
  onViewLog,
}: {
  name: string;
  problem: NonNullable<LiveLane["problem"]>;
  /** Absent while the lane's log is already open. */
  onViewLog?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pb-2.5 text-xs text-destructive">
      <p className="min-w-0 break-words">
        <span className="font-semibold">
          {problem.neverStarted
            ? `Couldn't start ${name}.`
            : `${name} hit an error.`}
        </span>{" "}
        {problem.cause}
      </p>
      {onViewLog ? (
        <button
          type="button"
          onClick={onViewLog}
          aria-label={`View log for ${name}`}
          className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
        >
          View log
        </button>
      ) : null}
    </div>
  );
}

const Empty = () => <span className="text-muted-foreground">—</span>;

const SELECTED_MARK = "shadow-[inset_2px_0_0_var(--primary)]";

export function LocalLiveLane({
  lane,
  selected,
  onSelect,
}: {
  lane: LiveLane;
  selected: boolean;
  onSelect: () => void;
}) {
  const name = harnessDisplayName(lane.harnessId);
  const status = laneStatus(lane);
  const cellsLabel = lane.cases
    .map((c, i) => `Case ${i + 1} ${c.title}: ${c.cells.join(", ")}.`)
    .join(" ");
  return (
    <div
      data-slot="run-row"
      data-state={selected ? "selected" : undefined}
      className={cn(
        "border-b border-border transition-colors",
        selected ? ["bg-accent", SELECTED_MARK] : "hover:bg-muted/50",
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          LANE_GRID,
          "w-full py-3 text-left text-sm",
          // Some skins fill the selected button, which would cover the row's mark.
          selected && SELECTED_MARK,
        )}
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {lane.model ?? "default model"}
          </span>
        </span>
        <span
          role="img"
          className="flex flex-wrap items-center gap-2.5"
          aria-label={cellsLabel}
        >
          {lane.cases.map((c, caseIndex) => (
            <span key={c.caseId} className="flex flex-wrap gap-[3px]">
              {c.cells.map((state, i) => (
                <Cell
                  key={i}
                  state={state}
                  title={`Case ${caseIndex + 1} ${c.title} · iteration ${i + 1}: ${state}`}
                />
              ))}
            </span>
          ))}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className={cn("font-medium", status.tone)}>{status.main}</span>
          {status.detail ? (
            <span className="truncate text-xs text-muted-foreground">
              {status.detail}
            </span>
          ) : null}
        </span>
        <LaneResult lane={lane} />
        <span className="font-mono text-xs">
          {lane.tokens > 0 ? formatCompactNumber(lane.tokens) : <Empty />}
        </span>
        <span className="font-mono text-xs">
          {lane.status === "running" ? (
            <Empty />
          ) : (
            formatClock(lane.elapsedMs)
          )}
        </span>
      </button>
      {lane.problem ? (
        <LaneProblem
          name={name}
          problem={lane.problem}
          onViewLog={selected ? undefined : onSelect}
        />
      ) : null}
    </div>
  );
}

/** Passed, failed and errored counts, one per line, leaving out the zeros. */
function LaneResult({ lane }: { lane: LiveLane }) {
  const none = { passed: 0, failed: 0, errored: 0 };
  const rows = [
    { text: countsText({ ...none, passed: lane.passed }), tone: "text-success" },
    {
      text: countsText({ ...none, failed: lane.failed }),
      tone: "text-destructive",
    },
    {
      text: countsText({ ...none, errored: lane.errored }),
      tone: "text-destructive",
    },
  ].filter((row) => row.text);
  return (
    <span className="flex flex-col text-xs font-medium">
      {rows.length === 0 ? <Empty /> : null}
      {rows.map((row) => (
        <span key={row.text} className={row.tone}>
          {row.text}
        </span>
      ))}
    </span>
  );
}
