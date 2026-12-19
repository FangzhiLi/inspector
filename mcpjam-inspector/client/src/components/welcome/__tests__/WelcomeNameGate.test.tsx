import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUseAuth = vi.fn();

vi.mock("@workos-inc/authkit-react", () => ({
  useAuth: (...args: unknown[]) => mockUseAuth(...args),
}));

type Gate = typeof import("../WelcomeNameGate");
type Store = typeof import("@/lib/guest-display-name");

async function load(): Promise<{ gate: Gate; store: Store }> {
  vi.resetModules();
  const store = await import("@/lib/guest-display-name");
  const gate = await import("../WelcomeNameGate");
  return { gate, store };
}

describe("WelcomeNameGate", () => {
  beforeEach(() => {
    localStorage.clear();
    mockUseAuth.mockReturnValue({ user: null, isLoading: false });
  });

  it("welcomes a guest with no name and keeps Continue disabled for blank input", async () => {
    const { gate } = await load();
    render(<gate.WelcomeNameGate />);
    expect(
      screen.getByRole("heading", { name: "Welcome to MCPJam" }),
    ).toBeTruthy();
    expect(screen.getByText("Tell us your name to get started.")).toBeTruthy();
    const label = screen.getByText("Your name");
    expect(label.tagName).toBe("LABEL");
    expect(screen.getByLabelText("Your name")).toBe(
      screen.getByPlaceholderText("e.g. Alex Chen"),
    );
    const button = screen.getByRole("button", { name: "Continue" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "   " },
    });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves the name on Enter and gets out of the way", async () => {
    const { gate, store } = await load();
    render(<gate.WelcomeNameGate />);
    const input = screen.getByLabelText("Your name");
    fireEvent.change(input, { target: { value: "Isa Hu" } });
    fireEvent.submit(input.closest("form")!);
    expect(
      screen.queryByRole("heading", { name: "Welcome to MCPJam" }),
    ).toBeNull();
    expect(store.readGuestDisplayName()).toBe("Isa Hu");
  });

  it("stays hidden for a signed-in user", async () => {
    mockUseAuth.mockReturnValue({ user: { id: "u1" }, isLoading: false });
    const { gate } = await load();
    const { container } = render(<gate.WelcomeNameGate />);
    expect(container.innerHTML).toBe("");
  });

  it("stays hidden while sign-in is still resolving", async () => {
    mockUseAuth.mockReturnValue({ user: null, isLoading: true });
    const { gate } = await load();
    const { container } = render(<gate.WelcomeNameGate />);
    expect(container.innerHTML).toBe("");
  });

  it("stays hidden for a guest who already gave a name", async () => {
    localStorage.setItem("mcpjam-guest-display-name-v1", "Isa Hu");
    const { gate } = await load();
    const { container } = render(<gate.WelcomeNameGate />);
    expect(container.innerHTML).toBe("");
  });

  it("Change name prefills the current name, and Cancel keeps it", async () => {
    localStorage.setItem("mcpjam-guest-display-name-v1", "Isa Hu");
    const { gate, store } = await load();
    render(<gate.WelcomeNameGate />);
    act(() => store.startEditingGuestDisplayName());
    const input = screen.getByLabelText("Your name") as HTMLInputElement;
    expect(input.value).toBe("Isa Hu");
    fireEvent.change(input, { target: { value: "Someone else" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.queryByRole("heading", { name: "Welcome to MCPJam" }),
    ).toBeNull();
    expect(store.readGuestDisplayName()).toBe("Isa Hu");
  });

  it("Escape cancels a name change", async () => {
    localStorage.setItem("mcpjam-guest-display-name-v1", "Isa Hu");
    const { gate, store } = await load();
    render(<gate.WelcomeNameGate />);
    act(() => store.startEditingGuestDisplayName());
    fireEvent.keyDown(screen.getByLabelText("Your name"), {
      key: "Escape",
    });
    expect(
      screen.queryByRole("heading", { name: "Welcome to MCPJam" }),
    ).toBeNull();
  });

  it("keeps focus inside the welcome page", async () => {
    const { gate } = await load();
    render(
      <>
        <button type="button">Behind the page</button>
        <gate.WelcomeNameGate />
      </>,
    );
    const input = await screen.findByLabelText("Your name");
    act(() => {
      (screen.getByText("Behind the page") as HTMLButtonElement).focus();
    });
    expect(document.activeElement).toBe(input);
  });

  it("Escape cancels a name change wherever focus is in the page", async () => {
    localStorage.setItem("mcpjam-guest-display-name-v1", "Isa Hu");
    const { gate, store } = await load();
    render(<gate.WelcomeNameGate />);
    act(() => store.startEditingGuestDisplayName());
    const cancel = screen.getByRole("button", { name: "Cancel" });
    act(() => cancel.focus());
    fireEvent.keyDown(cancel, { key: "Escape" });
    expect(
      screen.queryByRole("heading", { name: "Welcome to MCPJam" }),
    ).toBeNull();
    expect(store.readGuestDisplayName()).toBe("Isa Hu");
  });

  it("Escape does not dismiss the first visit", async () => {
    const { gate } = await load();
    render(<gate.WelcomeNameGate />);
    fireEvent.keyDown(screen.getByLabelText("Your name"), {
      key: "Escape",
    });
    expect(
      screen.getByRole("heading", { name: "Welcome to MCPJam" }),
    ).toBeTruthy();
  });
});
