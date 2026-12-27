import { Button } from "@mcpjam/design-system/button";
import type { PickedRun } from "./run-pick-rules";

/**
 * Beside a runs table's title: what to tick, then Compare once two are ticked.
 * Always as tall as its buttons, so ticking a run never moves the table.
 */
export function LocalRunPickBar({
  picked,
  onCompare,
  onClear,
  hint = "Tick two finished runs to compare",
}: {
  picked: readonly PickedRun[];
  onCompare: (aRunId: string, bRunId: string) => void;
  onClear: () => void;
  hint?: string;
}) {
  const [first, second] = picked;
  return (
    <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <span role="status" className="text-xs text-muted-foreground">
        {second
          ? `${first.name} and ${second.name} selected`
          : first
            ? `${first.name} selected · tick one more`
            : hint}
      </span>
      {second ? (
        <>
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            onClick={() => onCompare(first.id, second.id)}
          >
            Compare
          </Button>
          <Button variant="ghost" size="sm" className="h-7" onClick={onClear}>
            Clear
          </Button>
        </>
      ) : null}
    </div>
  );
}
