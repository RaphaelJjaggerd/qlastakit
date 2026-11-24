// Sign-in and sign-up on Better Auth's client. Errors are shown by code, never by the
// server's text (PRD 2.2: codes, not text; messages come from the message files).
import { Button, Input, Label } from "@qlastakit/ui";
import { Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { createWebAuthClient } from "@/auth-client";
import { appConfig } from "@/config/app.config";
import type { MessageKey } from "@/i18n";

// One client per page load; it holds no state beyond Better Auth's own atoms.
let client: ReturnType<typeof createWebAuthClient> | undefined;
const authClient = () => (client ??= createWebAuthClient());

const ERROR_KEYS: Record<string, MessageKey> = {
  INVALID_EMAIL_OR_PASSWORD: "auth.error.invalidCredentials",
  USER_ALREADY_EXISTS: "auth.error.userExists",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "auth.error.userExists",
  PASSWORD_TOO_SHORT: "auth.error.passwordShort",
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);
  const signUp = mode === "sign-up";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = field(form, "email");
    const password = field(form, "password");
    setPending(true);
    setError(null);
    const { error: failure } = signUp
      ? await authClient().signUp.email({ name: field(form, "name"), email, password })
      : await authClient().signIn.email({ email, password });
    setPending(false);
    if (failure) {
      setError(ERROR_KEYS[failure.code ?? ""] ?? "auth.error.generic");
      return;
    }
    await router.invalidate();
    await router.navigate({ to: appConfig.authenticatedEntryPath });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="title-display">{t(signUp ? "auth.signUp.title" : "auth.signIn.title")}</h1>
      {signUp && (
        <div className="space-y-2">
          <Label htmlFor="name">{t("auth.field.name")}</Label>
          <Input id="name" name="name" autoComplete="name" required />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">{t("auth.field.email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">{t("auth.field.password")}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={signUp ? "new-password" : "current-password"}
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
        {t(signUp ? "auth.signUp.submit" : "auth.signIn.submit")}
      </Button>
      <p className="text-sm text-muted-foreground">
        {t(signUp ? "auth.signUp.switch" : "auth.signIn.switch")}{" "}
        <Link to={signUp ? "/sign-in" : "/sign-up"} className="underline">
          {t(signUp ? "auth.signIn.title" : "auth.signUp.title")}
        </Link>
      </p>
    </form>
  );
}
