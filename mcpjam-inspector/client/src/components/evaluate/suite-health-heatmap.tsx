import { cn } from "@/lib/utils";
import {
  healthDateLabel,
  healthRateLabel,
  type SuiteHealthGrid,
  type SuiteHealthPoint,
} from "./suite-health-model";
import { useStartAtNewest } from "./use-start-at-newest";

/**
 * Pass-rate bands, worst first. Tints under the reading foreground, because
 * small text on a solid status fill falls short of AA; the dark steps are
 * lighter tints for the same reason. Every cell also prints its rate, so the
 * color never carries the value alone.
 */
const BANDS = [
  {
    label: "0%",
    includes: (rate: number) => rate === 0,
    className: "bg-destructive/55 dark:bg-destructive/45",
  },
  {
    label: "1–49%",
    includes: (rate: number) => rate < 50,
    className: "bg-destructive/20",
  },
  {
    label: "50–79%",
    includes: (rate: number) => rate < 80,
    className: "bg-warning/25 dark:bg-warning/20",
  },
  {
    label: "80–99%",
    includes: (rate: number) => rate < 100,
    className: "bg-success/25 dark:bg-success/15",
  },
  {
    label: "100%",
    includes: () => true,
    className: "bg-success/60 dark:bg-success/35",
  },
];

const NOT_RUN_CLASS = "border border-dashed border-muted-foreground/60";

/** Gray, outside the pass-rate scale: the agent broke, it did not fail. */
const ERROR_CLASS = "bg-muted-foreground/25";

function bandClass(rate: number | null): string {
  if (rate === null) return ERROR_CLASS;
  return BANDS.find((band) => band.includes(rate))!.className;
}

export function describeHealthPoint(point: SuiteHealthPoint): string {
  const { rate, passed, total, errored } = point;
  const iterations = total === 1 ? "iteration" : "iterations";
  const result =
    rate === null
      ? `No result · ${errored} of ${total} ${iterations} errored`
      : `${healthRateLabel(rate)} · ${passed} of ${total} ${iterations} passed${
          errored ? `, ${errored} errored` : ""
        }`;
  return `${result} · ${healthDateLabel(point.date)}`;
}

const CLIENT_COLUMN_PX = 208;
const MIN_COLUMN_PX = 84;
/** Two runs should read as two cells, not as two banners. */
const MAX_COLUMN_PX = 176;

/** One row per client, one column per suite or launch, one cell per run. */
export function SuiteHealthHeatmap({
  grid,
  label,
  selected,
  onSelect,
  onHoverRun,
  startAtNewest = false,
}: {
  grid: SuiteHealthGrid;
  label: string;
  selected: SuiteHealthPoint | null;
  onSelect: (point: SuiteHealthPoint) => void;
  onHoverRun?: (key: string | null) => void;
  /** Open scrolled to the right, where the over-time view's newest runs are. */
  startAtNewest?: boolean;
}) {
  const scroller = useStartAtNewest(startAtNewest, grid.columns.length);
  return (
    // The padding gives the selection ring room inside the scroller.
    <div ref={scroller} className="overflow-x-auto pb-1">
      <table
        aria-label={label}
        className="w-full table-fixed border-separate border-spacing-1.5"
        style={{
          minWidth: CLIENT_COLUMN_PX + grid.columns.length * MIN_COLUMN_PX,
          maxWidth: CLIENT_COLUMN_PX + grid.columns.length * MAX_COLUMN_PX,
        }}
      >
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 w-52 bg-background text-left align-bottom text-[13px] font-medium text-muted-foreground"
            >
              Client
            </th>
            {grid.columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="align-bottom text-[13px] font-medium leading-tight"
              >
                <span className="line-clamp-2 break-words" title={column.label}>
                  {column.label}
                </span>
                <span className="mt-0.5 block font-normal text-muted-foreground">
                  {healthDateLabel(column.date)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.clients.map((client) => (
            <tr key={client.key}>
              <th
                scope="row"
                className="sticky left-0 z-10 bg-background text-left"
              >
                <span className="flex items-baseline justify-between gap-2 pr-3">
                  <span
                    className="truncate text-sm font-semibold"
                    title={client.name}
                  >
                    {client.name}
                  </span>
                  <span
                    className="text-xl font-semibold tabular-nums"
                    data-testid="suite-health-average"
                  >
                    {client.average === null ? (
                      <>
                        <span aria-hidden>–</span>
                        <span className="sr-only">No graded runs</span>
                      </>
                    ) : (
                      healthRateLabel(client.average)
                    )}
                  </span>
                </span>
              </th>
              {grid.columns.map((column) => {
                const point = column.cells.get(client.key);
                if (!point)
                  return (
                    <td key={column.key} className="p-0">
                      <span
                        className={cn(
                          "flex h-13 items-center justify-center rounded-md text-sm text-muted-foreground",
                          NOT_RUN_CLASS,
                        )}
                      >
                        <span aria-hidden>–</span>
                        <span className="sr-only">Not run</span>
                      </span>
                    </td>
                  );
                const description = `${point.clientName}, ${column.label}: ${describeHealthPoint(point)}`;
                return (
                  <td key={column.key} className="p-0">
                    <button
                      type="button"
                      data-testid="suite-health-cell"
                      aria-label={description}
                      aria-pressed={point === selected}
                      title={description}
                      onClick={() => onSelect(point)}
                      onMouseEnter={() => onHoverRun?.(point.key)}
                      onMouseLeave={() => onHoverRun?.(null)}
                      onFocus={() => onHoverRun?.(point.key)}
                      onBlur={() => onHoverRun?.(null)}
                      className={cn(
                        "block h-13 w-full cursor-pointer rounded-md text-sm font-semibold tabular-nums text-foreground hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        bandClass(point.rate),
                        point === selected &&
                          "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                      )}
                    >
                      {point.rate === null
                        ? "Error"
                        : healthRateLabel(point.rate)}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SuiteHealthLegend() {
  return (
    <ul
      aria-label="Pass rate colors"
      className="flex flex-wrap gap-x-3.5 gap-y-2 text-[13px] text-muted-foreground"
    >
      {[
        ...BANDS,
        { label: "Error", className: ERROR_CLASS },
        { label: "Not run", className: NOT_RUN_CLASS },
      ].map((band) => (
        <li key={band.label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn("size-3.5 rounded-[3px]", band.className)}
          />
          {band.label}
        </li>
      ))}
    </ul>
  );
}
