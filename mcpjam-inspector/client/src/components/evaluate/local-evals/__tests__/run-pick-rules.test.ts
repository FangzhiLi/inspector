import { describe, expect, it } from "vitest";
import { pickedRuns, runPickState } from "../run-pick-rules";

const suiteOf = new Map([
  ["leval_x1", "lsuite_x"],
  ["leval_x2", "lsuite_x"],
  ["leval_y1", "lsuite_y"],
]);

function run(id: string, running = false) {
  return { id, suiteId: suiteOf.get(id) ?? "", name: id, running };
}

describe("runPickState", () => {
  it("offers any finished run while nothing is ticked", () => {
    expect(runPickState(run("leval_y1"), [], suiteOf)).toEqual({
      checked: false,
      disabled: false,
      label: "Select run leval_y1 to compare",
    });
  });

  it("offers runs of the ticked run's suite", () => {
    expect(runPickState(run("leval_x2"), ["leval_x1"], suiteOf).disabled).toBe(
      false,
    );
  });

  it("holds back runs of another suite", () => {
    expect(runPickState(run("leval_y1"), ["leval_x1"], suiteOf)).toEqual({
      checked: false,
      disabled: true,
      label: "Pick a run from the same suite",
    });
  });

  it("holds back a running run", () => {
    expect(runPickState(run("leval_x2", true), [], suiteOf)).toEqual({
      checked: false,
      disabled: true,
      label: "Run leval_x2 is still running",
    });
  });

  it("lets a ticked run be unticked", () => {
    expect(runPickState(run("leval_x1"), ["leval_x1"], suiteOf)).toEqual({
      checked: true,
      disabled: false,
      label: "Select run leval_x1 to compare",
    });
  });
});

describe("pickedRuns", () => {
  it("names the picks in the order ticked and drops deleted runs", () => {
    const rows = [
      { _id: "b", name: "L2" },
      { _id: "a", name: "L1" },
    ];
    expect(pickedRuns(["a", "gone", "b"], rows)).toEqual([
      { id: "a", name: "L1" },
      { id: "b", name: "L2" },
    ]);
  });
});
