import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, within } from "@/test";
import type {
  LocalEvalCaseResult,
  LocalEvalRun,
  LocalEvalRunSummary,
} from "../local-evals-api";
import { LocalLivePanel } from "../LocalLivePanel";

const api = vi.hoisted(() => ({
  responses: new Map<string, LocalEvalRun[]>(),
  stop: vi.fn(),
}));
vi.mock("../local-evals-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../local-evals-api")>()),
  // Like the server: a long poll with nothing newer waits until aborted.
  fetchLocalEvalRun: (id: string, after?: number, signal?: AbortSignal) => {
    const queue = api.responses.get(id)!;
    if (queue.length > 1) return Promise.resolve(queue.shift()!);
    if (after === undefined || queue[0].updatedAt > after)
      return Promise.resolve(queue[0]);
    return new Promise((_, reject) =>
      signal?.addEventListener("abort", () => reject(new Error("aborted"))),
    );
  },
  stopLocalEvalRun: (id: string) => api.stop(id),
}));

function result(
  caseId: string,
  over: Partial<LocalEvalCaseResult>,
): LocalEvalCaseResult {
  return {
    id: `${caseId}-${over.harnessId}-t1`,
    caseId,
    caseTitle: `Draw ${caseId}`,
    prompt: caseId,
    harnessId: "codex",
    trial: 1,
    status: "queued",
    passed: false,
    reasons: [],
    assistantText: "",
    toolCalls: [],
    usage: { inputTokens: 1000, outputTokens: 200, cachedReadTokens: 0 },
    latencyMs: 0,
    ...over,
  };
}

function run(
  id: string,
  harnessId: LocalEvalCaseResult["harnessId"],
  status: LocalEvalRun["status"],
  results: Partial<LocalEvalCaseResult>[],
): LocalEvalRun {
  return {
    id,
    launchGroupId: "g",
    createdAt: Date.now() - 65_000,
    updatedAt: Date.now(),
    status,
    phase: "",
    suiteId: "lsuite_x",
    suiteName: "X",
    harnesses: [harnessId],
    serverNames: [],
    trials: 1,
    results: results.map((r, i) =>
      result(String.fromCharCode(97 + i), { harnessId, ...r }),
    ),
    summaries: [],
  };
}

const NO_TOKENS = { inputTokens: 0, outputTokens: 0, cachedReadTokens: 0 };

const summaryOf = (r: LocalEvalRun): LocalEvalRunSummary => ({
  id: r.id,
  launchGroupId: r.launchGroupId,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  status: r.status,
  phase: r.phase,
  suiteId: r.suiteId,
  suiteName: r.suiteName,
  harnesses: r.harnesses,
  serverNames: r.serverNames,
  trials: r.trials,
  permissionPolicy: "approve",
  totalCases: r.results.length,
  summaries: [],
});

const codexRunning = () =>
  run("leval_1", "codex", "running", [
    { status: "done", passed: true, finishedAt: Date.now() - 1000 },
    { status: "running", startedAt: Date.now() - 500 },
  ]);
const claudeDone = () =>
  run("leval_2", "claude-code", "done", [
    { status: "done", passed: true },
    {
      status: "done",
      passed: false,
      reasons: ["create_view was never called"],
    },
  ]);

beforeEach(() => {
  api.responses.clear();
  api.stop.mockReset().mockResolvedValue(undefined);
});

function renderPanel(runs: LocalEvalRun[]) {
  for (const r of runs) api.responses.set(r.id, [r]);
  const props = {
    summaries: runs.map(summaryOf),
    onOpenRun: vi.fn(),
    onStopped: vi.fn(),
  };
  const view = renderWithProviders(<LocalLivePanel {...props} />);
  return { props, view };
}

describe("LocalLivePanel", () => {
  it("shows one lane per client with what it is running now", async () => {
    renderPanel([codexRunning(), claudeDone()]);
    const codex = await screen.findByRole("button", { name: /^Codex/ });
    expect(codex).toHaveTextContent("1 running");
    expect(
      within(codex).getByLabelText(
        "Case 1 Draw a: passed. Case 2 Draw b: running.",
      ),
    ).toBeInTheDocument();
    const claude = screen.getByRole("button", { name: /^Claude Code/ });
    expect(claude).toHaveTextContent("Done");
    expect(screen.getByText(/^3 \/ 4 done · 1:0\d$/)).toBeInTheDocument();
    expect(screen.getByText("errored")).toBeInTheDocument();
  });

  it("shows the picked lane's log", async () => {
    renderPanel([codexRunning(), claudeDone()]);
    const log = await screen.findByRole("list", { name: "Codex log" });
    expect(log).toHaveTextContent("Case 2 · iteration 1 running");
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /^Claude Code/ }));
    expect(
      screen.getByRole("list", { name: "Claude Code log" }),
    ).toHaveTextContent(
      "Case 2 · iteration 1 failed: create_view was never called",
    );
  });

  it("says why a client errored without opening its log", async () => {
    const error =
      "ACP connection closed (Failed to start ACP server: Error: token lookup timed out)";
    renderPanel([
      codexRunning(),
      run("leval_2", "copilot", "done", [
        { status: "errored", error, usage: NO_TOKENS },
        { status: "errored", error, usage: NO_TOKENS },
      ]),
    ]);
    const copilot = await screen.findByRole("button", { name: /Errored/ });
    expect(copilot).toHaveTextContent("2 errors");
    expect(copilot).not.toHaveTextContent("Done");
    expect(screen.getByText("Couldn't start Copilot.")).toBeInTheDocument();
    expect(screen.getByText(/^token lookup timed out\.$/)).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "View log for Copilot" }));
    expect(
      screen.getByRole("list", { name: "Copilot log" }),
    ).toHaveTextContent(error);
    expect(
      screen.queryByRole("button", { name: "View log for Copilot" }),
    ).toBeNull();
  });

  it("shows no tokens or time until there are some", async () => {
    renderPanel([
      run("leval_1", "codex", "running", [
        { status: "running", usage: NO_TOKENS },
        { usage: NO_TOKENS },
      ]),
    ]);
    const codex = await screen.findByRole("button", { name: /^Codex/ });
    expect(codex).toHaveTextContent(/1 running1 queued———$/);
  });

  it("shows a stop at once, and goes back if it fails", async () => {
    let fail = (_: Error) => {};
    api.stop.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    renderPanel([
      run("leval_1", "codex", "running", [{ status: "running" }, {}]),
    ]);
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Stop all" }));
    const codex = screen.getByRole("button", { name: /^Codex/ });
    expect(codex).toHaveTextContent("Finishing 1 · 1 won't run");
    expect(
      screen.getByRole("heading", { name: /^Stopping · started/ }),
    ).toBeInTheDocument();
    for (const button of screen.getAllByRole("button", { name: "Stopping…" }))
      expect(button).toBeDisabled();
    fail(new Error("offline"));
    expect(
      await screen.findByRole("button", { name: "Stop all" }),
    ).toBeEnabled();
  });

  it("stops every running client from Stop all", async () => {
    const { props } = renderPanel([codexRunning(), claudeDone()]);
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Stop all" }));
    expect(api.stop).toHaveBeenCalledTimes(1);
    expect(api.stop).toHaveBeenCalledWith("leval_1");
    expect(props.onStopped).toHaveBeenCalled();
  });

  it("opens a finished lane's report", async () => {
    const { props } = renderPanel([codexRunning(), claudeDone()]);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: /^Claude Code/ }),
    );
    await user.click(screen.getByRole("button", { name: "Open report" }));
    expect(props.onOpenRun).toHaveBeenCalledWith("leval_2");
  });

  it("keeps the lanes with their results once the launch finishes, until dismissed", async () => {
    const running = codexRunning();
    const finished = {
      ...running,
      updatedAt: running.updatedAt + 1,
      status: "done" as const,
      results: running.results.map((r) => ({
        ...r,
        status: "done" as const,
        passed: true,
      })),
    };
    api.responses.set(running.id, [running, finished]);
    api.responses.set("leval_2", [claudeDone()]);
    const props = {
      summaries: [summaryOf(running), summaryOf(claudeDone())],
      onOpenRun: vi.fn(),
      onStopped: vi.fn(),
    };
    const { rerender } = renderWithProviders(<LocalLivePanel {...props} />);
    rerender(
      <LocalLivePanel
        {...props}
        summaries={[summaryOf(finished), summaryOf(claudeDone())]}
      />,
    );
    expect(await screen.findByText(/^3 of 4 passed/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /^Finished · started/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Codex/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop all" })).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("button", { name: /^Codex/ })).toBeNull();
  });

  it("shows nothing when no run is going", () => {
    const { view } = renderPanel([claudeDone()]);
    expect(view.container).toBeEmptyDOMElement();
  });
});
