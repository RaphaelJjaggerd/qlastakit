// Forgot-password and reset-password screens on Better Auth's client (PRD 2.3). Errors are
// shown by code, never by the server's text (PRD 2.2).
import { Button, Input, Label } from "@qlastakit/ui";
import { Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { appConfig } from "@/config/app.config";
import type { MessageKey } from "@/i18n";

const ERROR_KEYS: Record<string, MessageKey> = {
  INVALID_TOKEN: "auth.reset.linkInvalid",
  PASSWORD_TOO_SHORT: "auth.error.passwordShort",
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export function ForgotPasswordForm() {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = field(new FormData(e.currentTarget), "email");
    setPending(true);
    setError(null);
    const failure = await router.options.context.sessionSource.requestPasswordReset(email);
    setPending(false);
    if (failure !== null) {
      setError("auth.error.generic");
      return;
    }
    // The same answer for any address: the screen never says whether an account exists.
    setSent(true);
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <h1 className="title-display">{t("auth.checkEmail.title")}</h1>
        <p role="status">{t("auth.forgot.sent")}</p>
        <Link to={appConfig.signInPath} className="underline">
          {t("auth.signIn.title")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="title-display">{t("auth.forgot.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("auth.forgot.body")}</p>
      <div className="space-y-2">
        <Label htmlFor="email">{t("auth.field.email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {t("auth.forgot.submit")}
      </Button>
      <p className="text-sm">
        <Link to={appConfig.signInPath} className="underline">
          {t("auth.signIn.title")}
        </Link>
      </p>
    </form>
  );
}

/** `token` is the emailed link's token; no token (or an error from the API) is a dead link. */
export function ResetPasswordForm({ token, failed }: { token?: string; failed: boolean }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(failed ? "auth.reset.linkInvalid" : null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const password = field(new FormData(e.currentTarget), "password");
    setPending(true);
    setError(null);
    const failure = await router.options.context.sessionSource.resetPassword(token, password);
    setPending(false);
    if (failure !== null) {
      setError(ERROR_KEYS[failure] ?? "auth.error.generic");
      return;
    }
    await router.navigate({ to: appConfig.signInPath, search: { reset: 1 } });
  }

  if (!token || failed) {
    return (
      <div className="space-y-4">
        <h1 className="title-display">{t("auth.reset.title")}</h1>
        <p role="alert" className="text-sm text-destructive">
          {t("auth.reset.linkInvalid")}
        </p>
        <Link to="/forgot-password" className="underline">
          {t("auth.forgot.title")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="title-display">{t("auth.reset.title")}</h1>
      <div className="space-y-2">
        <Label htmlFor="password">{t("auth.reset.newPassword")}</Label>
        <Input
          id="password"
          name="password"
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
      <Button type="submit" disabled={pending}>
        {t("auth.reset.submit")}
      </Button>
    </form>
  );
}
