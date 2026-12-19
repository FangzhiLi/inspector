/**
 * The two runs being compared, as cards: A (the page's run) and B (the
 * comparison, which can be changed or dropped), with a swap between them.
 */
import type { ReactNode } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@mcpjam/design-system/button";
import { cn } from "@mcpjam/design-system/cn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@mcpjam/design-system/select";
import { HostChipLogo } from "@/components/hosts/host-chip";
import { resolveHostLogo } from "@/lib/host-logo";
import type { LocalEvalRun } from "./local-evals-api";
import {
  harnessDisplayName,
  harnessLogoName,
} from "./suite-local-harness-prefs";
import { SideTag } from "./LocalCompareView";

const SINGLE_RUN = "__single__";

/** What a card shows; a full run and a run summary both have it. */
type CardRun = Pick<
  LocalEvalRun,
  "id" | "createdAt" | "status" | "phase" | "harnesses" | "trials" | "summaries"
>;

/** L1 is the suite's oldest run, as in the runs table. */
function runNumber(run: CardRun, suiteRuns: readonly CardRun[]) {
  const older = suiteRuns.filter(
    (other) => other.createdAt < run.createdAt,
  ).length;
  return `L${older + 1}`;
}

export function runTitle(run: CardRun, suiteRuns: readonly CardRun[]): string {
  const clients = run.harnesses.map((id) => harnessDisplayName(id)).join(" + ");
  const models = [
    ...new Set(
      run.summaries.flatMap((item) => (item.model ? [item.model] : [])),
    ),
  ].join(", ");
  return [clients, models, runNumber(run, suiteRuns)]
    .filter(Boolean)
    .join(" · ");
}

/** A compared run: the cards also say what it ran with and why it failed. */
type ComparedRun = CardRun &
  Pick<LocalEvalRun, "serverNames" | "permissionPolicy" | "error">;

function runSetup(run: ComparedRun): string {
  const servers =
    run.serverNames.length > 0
      ? `servers: ${run.serverNames.join(", ")}`
      : "no MCP servers";
  return `${servers} · policy: ${run.permissionPolicy ?? "approve"}`;
}

function runFacts(run: CardRun): string {
  const costs = run.summaries.flatMap((item) =>
    typeof item.costUsdTotal === "number" ? [item.costUsdTotal] : [],
  );
  return [
    new Date(run.createdAt).toLocaleString(),
    `${run.trials} iteration${run.trials === 1 ? "" : "s"}`,
    costs.length > 0
      ? `$${costs.reduce((sum, cost) => sum + cost, 0).toFixed(2)}`
      : null,
    run.status === "done" ? null : run.phase || run.status,
  ]
    .filter(Boolean)
    .join(" · ");
}

function RunCard({
  side,
  run,
  suiteRuns,
  children,
}: {
  side: "A" | "B";
  run: ComparedRun;
  suiteRuns: readonly CardRun[];
  children?: ReactNode;
}) {
  const primary = run.harnesses[0];
  const logoName = primary ? harnessLogoName(primary) : null;
  return (
    <div
      role="group"
      aria-label={`Run ${side}`}
      className={cn(
        "flex min-w-0 flex-1 items-start justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-card-foreground",
        side === "A" ? "border-foreground/40" : "border-primary",
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <SideTag side={side} />
          Run {side}
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          {logoName ? (
            <HostChipLogo
              logoSrc={resolveHostLogo({ name: logoName })}
              name={harnessDisplayName(primary)}
              size="sm"
            />
          ) : null}
          <span className="truncate text-sm font-semibold">
            {runTitle(run, suiteRuns)}
          </span>
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {runFacts(run)}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {runSetup(run)}
        </div>
        {run.error ? (
          <p className="text-xs text-destructive">{run.error}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function LocalCompareRunCards({
  a,
  b,
  suiteRuns,
  onSwap,
  onChangeB,
}: {
  a: ComparedRun;
  b: ComparedRun;
  suiteRuns: readonly CardRun[];
  onSwap: () => void;
  /** Another run to compare with, or null to leave compare. */
  onChangeB: (runId: string | null) => void;
}) {
  const options = suiteRuns.filter((run) => run.id !== a.id);
  return (
    <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
      <RunCard side="A" run={a} suiteRuns={suiteRuns} />
      <Button
        variant="outline"
        size="icon"
        className="shrink-0 self-center rounded-full"
        aria-label="Swap A and B"
        onClick={onSwap}
      >
        <ArrowLeftRight className="size-4" aria-hidden />
      </Button>
      <RunCard side="B" run={b} suiteRuns={suiteRuns}>
        {/* No value: the trigger reads "Change run", not B's title again. */}
        <Select
          value=""
          onValueChange={(value) =>
            onChangeB(value === SINGLE_RUN ? null : value)
          }
        >
          <SelectTrigger
            size="sm"
            className="shrink-0 text-xs"
            aria-label="Change run B"
            data-testid="local-run-compare-select"
          >
            <SelectValue placeholder="Change run" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SINGLE_RUN}>Single run view</SelectItem>
            {options.map((run) => (
              <SelectItem key={run.id} value={run.id}>
                {runTitle(run, suiteRuns)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </RunCard>
    </div>
  );
}
