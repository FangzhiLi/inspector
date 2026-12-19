/**
 * Which local runs can be ticked to compare: finished runs, all from the
 * suite of the runs already ticked (other suites have other cases).
 */
export type PickableRun = {
  id: string;
  suiteId: string;
  name: string;
  running: boolean;
};

export type RunPickState = { checked: boolean; disabled: boolean; label: string };

export function runPickState(
  run: PickableRun,
  picked: readonly string[],
  suiteOf: ReadonlyMap<string, string>,
): RunPickState {
  const label = `Select run ${run.name} to compare`;
  if (picked.includes(run.id)) return { checked: true, disabled: false, label };
  if (run.running) {
    return {
      checked: false,
      disabled: true,
      label: `Run ${run.name} is still running`,
    };
  }
  if (picked.some((id) => suiteOf.get(id) !== run.suiteId)) {
    return {
      checked: false,
      disabled: true,
      label: "Pick a run from the same suite",
    };
  }
  return { checked: false, disabled: false, label };
}
