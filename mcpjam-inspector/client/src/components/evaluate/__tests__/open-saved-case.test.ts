import { describe, expect, it, vi } from "vitest";
import { openSavedCase } from "../case-steps/open-saved-case";

function navigation() {
  return { toSuiteOverview: vi.fn(), toTestEdit: vi.fn() };
}

describe("openSavedCase", () => {
  it("returns a local case to its suite's test case list", () => {
    const nav = navigation();
    openSavedCase(nav, "lsuite_1", "lcase_1");
    expect(nav.toSuiteOverview).toHaveBeenCalledWith("lsuite_1", "test-cases");
    expect(nav.toTestEdit).not.toHaveBeenCalled();
  });

  it("opens a cloud case's own page in place", () => {
    const nav = navigation();
    openSavedCase(nav, "suite-1", "case-1");
    expect(nav.toTestEdit).toHaveBeenCalledWith("suite-1", "case-1", {
      replace: true,
    });
    expect(nav.toSuiteOverview).not.toHaveBeenCalled();
  });
});
