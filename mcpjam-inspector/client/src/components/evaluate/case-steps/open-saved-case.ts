import { isLocalEvalSuiteId } from "../local-evals/use-local-eval-suites";

/**
 * Where a newly saved case goes. A local case has no results page until it
 * runs, so it returns to the suite's case list; a cloud case opens its own
 * page in place of the draft.
 */
export function openSavedCase(
  navigation: {
    toSuiteOverview: (suiteId: string, view?: "test-cases") => void;
    toTestEdit: (
      suiteId: string,
      testCaseId: string,
      options?: { replace?: boolean },
    ) => void;
  },
  suiteId: string,
  testCaseId: string,
): void {
  if (isLocalEvalSuiteId(suiteId))
    navigation.toSuiteOverview(suiteId, "test-cases");
  else navigation.toTestEdit(suiteId, testCaseId, { replace: true });
}
