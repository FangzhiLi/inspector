import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useAuth } from "@workos-inc/authkit-react";
import { Button } from "@mcpjam/design-system/button";
import { Input } from "@mcpjam/design-system/input";
import {
  saveGuestDisplayName,
  stopEditingGuestDisplayName,
  useGuestDisplayName,
} from "@/lib/guest-display-name";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

const MAX_NAME_LENGTH = 60;

/**
 * A full-page welcome that asks a signed-out visitor what to call them.
 *
 * Shown once, until a name is saved, and again only when "Change name" asks
 * for it. A WorkOS user never sees it, and nor does anyone while sign-in is
 * still resolving, so a signed-in reload does not flash it.
 */
export function WelcomeNameGate() {
  const { name } = useGuestDisplayName();
  const open = useWelcomeNameGateOpen();
  if (!open) {
    return null;
  }

  return <WelcomeNameForm initialName={name ?? ""} canCancel={!!name} />;
}

/**
 * Whether the welcome page is up. Other full-page dialogs (first-run
 * onboarding) wait on it: a modal opened over it would block its input.
 */
export function useWelcomeNameGateOpen(): boolean {
  const { user, isLoading } = useAuth();
  const { name, isEditing } = useGuestDisplayName();
  return !user && !isLoading && (!name || isEditing);
}

function WelcomeNameForm({
  initialName,
  canCancel,
}: {
  initialName: string;
  canCancel: boolean;
}) {
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const [draft, setDraft] = useState(initialName);
  const canContinue = draft.trim().length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canContinue) saveGuestDisplayName(draft);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && canCancel) stopEditingGuestDisplayName();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-name-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background px-6"
    >
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-sm flex-col items-center text-center"
      >
        <img
          src={themeMode === "dark" ? "/mcp_jam_dark.png" : "/mcp_jam_light.png"}
          alt="MCPJam"
          className="h-6 w-auto"
        />
        <h1
          id="welcome-name-title"
          className="mt-10 text-2xl font-semibold tracking-tight text-foreground"
        >
          Welcome to MCPJam
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          What should we call you?
        </p>
        <Input
          autoFocus
          value={draft}
          maxLength={MAX_NAME_LENGTH}
          placeholder="Your name"
          aria-label="Your name"
          autoComplete="name"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          className="mt-8 h-10"
        />
        <Button
          type="submit"
          disabled={!canContinue}
          className="mt-3 h-10 w-full"
        >
          Continue
        </Button>
        {canCancel ? (
          <Button
            type="button"
            variant="ghost"
            onClick={stopEditingGuestDisplayName}
            className="mt-1 h-10 w-full text-muted-foreground"
          >
            Cancel
          </Button>
        ) : null}
      </form>
    </div>
  );
}
