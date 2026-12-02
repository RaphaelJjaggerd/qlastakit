// Security screen: change the password (PRD 2.3). Other sessions are signed out by the change.
// Errors are shown by Better Auth's code, never its text.
import { Button, Input, Label } from "@qlastakit/ui";
import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MessageKey } from "@/i18n";

const ERROR_KEYS: Record<string, MessageKey> = {
  INVALID_PASSWORD: "settings.error.invalidPassword",
  PASSWORD_TOO_SHORT: "settings.error.passwordShort",
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export function SecurityForm() {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(null);
    setSaved(false);
    const failure = await router.options.context.sessionSource.changePassword(
      field(data, "current"),
      field(data, "next"),
    );
    setPending(false);
    if (failure !== null) {
      setError(ERROR_KEYS[failure] ?? "settings.error.generic");
      return;
    }
    form.reset();
    setSaved(true);
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-4">
      <div className="space-y-2">
        <Label htmlFor="current-password">{t("settings.security.current")}</Label>
        <Input
          id="current-password"
          name="current"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">{t("settings.security.new")}</Label>
        <Input
          id="new-password"
          name="next"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm">
          {t("settings.security.saved")}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {t("settings.security.submit")}
      </Button>
    </form>
  );
}
