// Sign-in and sign-up on Better Auth's client. Errors are shown by code, never by the
// server's text (PRD 2.2: codes, not text; messages come from the message files).
import { Button, Input, Label } from "@qlastakit/ui";
import { Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { appConfig } from "@/config/app.config";
import type { MessageKey } from "@/i18n";

const ERROR_KEYS: Record<string, MessageKey> = {
  INVALID_EMAIL_OR_PASSWORD: "auth.error.invalidCredentials",
  EMAIL_NOT_VERIFIED: "auth.error.emailNotVerified",
  PASSWORD_TOO_SHORT: "auth.error.passwordShort",
};

// What the sign-in screen says about the verification link the user just followed.
export type AuthNotice = "verified" | "linkInvalid" | "passwordReset";

const NOTICE_KEYS: Record<AuthNotice, MessageKey> = {
  verified: "auth.notice.verified",
  linkInvalid: "auth.notice.linkInvalid",
  passwordReset: "auth.notice.passwordReset",
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

// `invite` is the invitation the user came from: it rides through the verification link and
// ends in the accept page. `email` is the invited address, filled in for the user.
export function AuthForm({
  mode,
  notice,
  invite,
  email: invitedEmail,
}: {
  mode: "sign-in" | "sign-up";
  notice?: AuthNotice;
  invite?: string;
  email?: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const signUp = mode === "sign-up";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = field(form, "email");
    const password = field(form, "password");
    setPending(true);
    setError(null);
    // The router's session source owns the Better Auth client, the same one sign-out uses.
    const { sessionSource } = router.options.context;
    const query = invite ? new URLSearchParams({ invite, email: invitedEmail ?? "" }) : null;
    // Sign-up: the verification link returns to sign-in carrying the invite. Sign-in: Better
    // Auth redirects the browser to this URL on success (a full reload), so it must be the
    // accept page itself; any other target would win over the router navigation below.
    const verifiedURL = query ? `${appConfig.emailVerifiedPath}&${query}` : undefined;
    const acceptURL = invite
      ? `/accept-invitation/${encodeURIComponent(invite)}?${new URLSearchParams({ email: invitedEmail ?? "" })}`
      : undefined;
    const failure = signUp
      ? await sessionSource.signUp(field(form, "name"), email, password, verifiedURL)
      : await sessionSource.signIn(email, password, acceptURL);
    setPending(false);
    if (failure !== null) {
      setError(ERROR_KEYS[failure] ?? "auth.error.generic");
      return;
    }
    // Sign-up opens no session: the user confirms the address from the email first.
    if (signUp) {
      setSent(true);
      return;
    }
    // One navigation only: a prior `invalidate()` reloads /sign-in, whose guest guard redirects
    // to the entry path, and the second navigation then aborts that session fetch mid-flight.
    if (invite) {
      await router.navigate({ to: "/accept-invitation/$id", params: { id: invite } });
      return;
    }
    await router.navigate({ to: appConfig.authenticatedEntryPath });
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <h1 className="title-display">{t("auth.checkEmail.title")}</h1>
        <p role="status">{t("auth.checkEmail.body")}</p>
        <Link to="/sign-in" className="underline">
          {t("auth.signIn.title")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="title-display">{t(signUp ? "auth.signUp.title" : "auth.signIn.title")}</h1>
      {notice && (
        <p role="status" className="text-sm">
          {t(NOTICE_KEYS[notice])}
        </p>
      )}
      {signUp && (
        <div className="space-y-2">
          <Label htmlFor="name">{t("auth.field.name")}</Label>
          <Input id="name" name="name" autoComplete="name" required />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">{t("auth.field.email")}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={invitedEmail}
          required
        />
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
      {!signUp && (
        <p className="text-sm">
          <Link to="/forgot-password" className="underline">
            {t("auth.forgot.link")}
          </Link>
        </p>
      )}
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
        <Link
          to={signUp ? "/sign-in" : "/sign-up"}
          search={invite ? { invite, email: invitedEmail } : undefined}
          className="underline"
        >
          {t(signUp ? "auth.signIn.title" : "auth.signUp.title")}
        </Link>
      </p>
    </form>
  );
}
