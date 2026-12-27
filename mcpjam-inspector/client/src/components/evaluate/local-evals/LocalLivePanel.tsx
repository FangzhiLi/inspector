/**
 * The Suite page's live view of a local launch: a lane per client with each
 * case's iterations as cells, and the picked lane's log. Stays, with the
 * results, after the launch finishes until dismissed.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@mcpjam/design-system/button";
import { cn } from "@mcpjam/design-system/cn";
import { useTick } from "@/hooks/use-tick";
import { stopLocalEvalRun, type LocalEvalRunSummary } from "./local-evals-api";
import {
  CellLegend,
  FOOT,
  LANE_GRID,
  LocalLiveLane,
  formatClock,
} from "./LocalLiveLane";
import {
  buildLiveLanes,
  countsText,
  type LiveLane,
  type LiveLogLine,
} from "./local-live-model";
import { harnessDisplayName } from "./suite-local-harness-prefs";
import { useLiveLocalRuns } from "./use-live-local-runs";

const TONE: Record<LiveLogLine["tone"], string> = {
  info: "text-muted-foreground",
  pass: "text-success",
  fail: "text-destructive",
  running: "text-muted-foreground",
};

const timeOf = (at: number | null) =>
  at === null ? "—" : new Date(at).toLocaleTimeString([], { hour12: false });

/** The table head and the log head share it, so their rules line up. */
const HEAD_HEIGHT = "h-10";

function LaneLog({
  lane,
  onOpenRun,
  onStop,
}: {
  lane: LiveLane;
  onOpenRun: (runId: string) => void;
  onStop: (runIds: string[]) => void;
}) {
  const name = harnessDisplayName(lane.harnessId);
  return (
    // Beside the lanes the log fills their height and scrolls, never stretching them.
    <aside className="min-w-0 border-t border-border @[60rem]:relative @[60rem]:min-h-60 @[60rem]:w-80 @[60rem]:shrink-0 @[60rem]:border-t-0 @[60rem]:border-l">
      <div className="flex flex-col @[60rem]:absolute @[60rem]:inset-0">
        <div
          className={cn(
            HEAD_HEIGHT,
            "flex shrink-0 items-center justify-between border-b border-border px-4",
          )}
        >
          <h3 className="text-sm font-semibold">{name}</h3>
          <span
            data-slot="section-label"
            className="text-xs uppercase text-muted-foreground"
          >
            Log
          </span>
        </div>
        <ol
          aria-label={`${name} log`}
          className="flex max-h-72 min-h-40 flex-1 flex-col gap-1.5 overflow-y-auto px-4 py-3 font-mono text-xs leading-relaxed @[60rem]:max-h-none @[60rem]:min-h-0"
        >
          {lane.log.map((line, i) => (
            <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-2">
              <span className="text-muted-foreground">{timeOf(line.at)}</span>
              <span className={TONE[line.tone]}>{line.text}</span>
            </li>
          ))}
        </ol>
        <div className={cn(FOOT, "px-3")}>
          {lane.status === "running" ? (
            <Button
              variant="outline"
              size="sm"
              className="w-full text-destructive"
              disabled={lane.stopping}
              onClick={() => onStop([lane.runId])}
            >
              {lane.stopping ? "Stopping…" : `Stop ${name}`}
            </Button>
          ) : (
            <Button
              size="sm"
              className="w-full"
              onClick={() => onOpenRun(lane.runId)}
            >
              Open report
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}

export function LocalLivePanel({
  summaries,
  onOpenRun,
  onStopped,
}: {
  summaries: readonly LocalEvalRunSummary[];
  onOpenRun: (runId: string) => void;
  /** After a stop request, so the run list reloads. */
  onStopped: () => void;
}) {
  const live = useLiveLocalRuns(summaries);
  // Shows a stop at once; the run itself reports it a poll later.
  const [stopAsked, setStopAsked] = useState<Record<string, number>>({});
  const runs = live.runs.map((run) => ({
    ...run,
    stopRequestedAt: run.stopRequestedAt ?? stopAsked[run.id],
  }));
  const running = runs.filter((run) => run.status === "running");
  // The elapsed clocks tick while something runs.
  useTick(1000, running.length > 0);
  const now = Date.now();
  const lanes = runs.flatMap((run) => buildLiveLanes(run, now));
  const [picked, setPicked] = useState<string | null>(null);
  if (lanes.length === 0) return null;

  const done = lanes.reduce((n, lane) => n + lane.done, 0);
  const total = lanes.reduce((n, lane) => n + lane.total, 0);
  const passed = lanes.reduce((n, lane) => n + lane.passed, 0);
  const failed = lanes.reduce((n, lane) => n + lane.failed, 0);
  const errored = lanes.reduce((n, lane) => n + lane.errored, 0);
  const finishing = lanes.reduce((n, lane) => n + lane.running, 0);
  const elapsed = Math.max(...lanes.map((lane) => lane.elapsedMs));

  const finished = running.length === 0;
  const stopping = !finished && running.every((run) => run.stopRequestedAt);
  const misses = countsText({ passed: 0, failed, errored });
  const summary = finished
    ? [`${passed} of ${total} passed`, misses]
    : [`${done} / ${total} done`, stopping && `finishing ${finishing}`];

  const keyOf = (lane: LiveLane) => `${lane.runId}:${lane.harnessId}`;
  const selected =
    lanes.find((lane) => keyOf(lane) === picked) ??
    lanes.find((lane) => lane.status === "running") ??
    lanes[0];
  const stop = async (runIds: string[]) => {
    const at = Date.now();
    setStopAsked((asked) => ({
      ...asked,
      ...Object.fromEntries(runIds.map((id) => [id, at])),
    }));
    try {
      await Promise.all(runIds.map((id) => stopLocalEvalRun(id)));
    } catch (error) {
      setStopAsked({});
      toast.error(
        `Couldn't stop the run: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    onStopped();
  };
  const caseCount = lanes[0].cases.length;
  const iterations = runs[0].trials;

  return (
    <section
      aria-labelledby="local-live-heading"
      className="@container overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-muted/50 px-4 py-2.5">
        <h2
          id="local-live-heading"
          data-slot="section-label"
          className="text-xs font-semibold uppercase tracking-wide text-foreground"
        >
          {finished ? "Finished" : stopping ? "Stopping" : "Live"} · started{" "}
          {new Date(runs[0].createdAt).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}
        </h2>
        <span className="text-sm text-muted-foreground">
          {lanes.length} {lanes.length === 1 ? "client" : "clients"} ·{" "}
          {caseCount} {caseCount === 1 ? "case" : "cases"} × {iterations}{" "}
          {iterations === 1 ? "iteration" : "iterations"}
        </span>
        <span className="flex-1" />
        <span className="font-mono text-xs">
          {[...summary, formatClock(elapsed)].filter(Boolean).join(" · ")}
        </span>
        {finished ? (
          <Button variant="outline" size="sm" onClick={live.dismiss}>
            Dismiss
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            disabled={stopping}
            onClick={() => void stop(running.map((run) => run.id))}
          >
            {stopping ? "Stopping…" : "Stop all"}
          </Button>
        )}
      </div>
      <div className="flex flex-col @[60rem]:flex-row">
        <div className="flex min-w-0 flex-1 overflow-x-auto">
          <div className="flex min-w-[47rem] flex-1 flex-col">
            <div
              data-slot="table-head"
              className={cn(
                LANE_GRID,
                HEAD_HEIGHT,
                "border-b border-border text-xs font-medium uppercase text-muted-foreground",
              )}
            >
              <span>Client</span>
              <span>Cases × iterations</span>
              <span>Status</span>
              <span>Result</span>
              <span>Tokens</span>
              <span>Time</span>
            </div>
            {lanes.map((lane) => (
              <LocalLiveLane
                key={keyOf(lane)}
                lane={lane}
                selected={lane === selected}
                onSelect={() => setPicked(keyOf(lane))}
              />
            ))}
            {/* Keeps the legend at the bottom; the overlap merges its rule with the last lane's. */}
            <div className="-mb-px flex-1" />
            <CellLegend withNotRun={lanes.some((lane) => lane.notRun > 0)} />
          </div>
        </div>
        <LaneLog
          lane={selected}
          onOpenRun={onOpenRun}
          onStop={(ids) => void stop(ids)}
        />
      </div>
    </section>
  );
}
