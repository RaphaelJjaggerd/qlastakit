// Sign-in and sign-up on Better Auth's client. Errors are shown by code, never by the
// server's text (PRD 2.2: codes, not text; messages come from the message files).
import { getPublicConfigOptions } from "@qlastakit/api-client";
import { Button, Input, Label } from "@qlastakit/ui";
import { useQuery } from "@tanstack/react-query";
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
export type AuthNotice =
  | "verified"
  | "linkInvalid"
  | "passwordReset"
  | "accountNotLinked"
  | "signInFailed";

const NOTICE_KEYS: Record<AuthNotice, MessageKey> = {
  verified: "auth.notice.verified",
  linkInvalid: "auth.notice.linkInvalid",
  passwordReset: "auth.notice.passwordReset",
  accountNotLinked: "auth.notice.accountNotLinked",
  signInFailed: "auth.notice.signInFailed",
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
  // Google is offered only when the deploy has it on; a failed lookup just hides the button.
  const google = useQuery(getPublicConfigOptions()).data?.googleSignIn === true;

  const acceptURL = invite
    ? `/accept-invitation/${encodeURIComponent(invite)}?${new URLSearchParams({ email: invitedEmail ?? "" })}`
    : undefined;

  async function onGoogle() {
    setPending(true);
    setError(null);
    const { sessionSource } = router.options.context;
    // A failure at Google returns to sign-in carrying the invite, so the way to accept stays open.
    const errorSearch = invite ? new URLSearchParams({ invite, email: invitedEmail ?? "" }) : null;
    // On success the browser is already on its way to Google; only a start failure returns.
    const failure = await sessionSource.signInWithGoogle(
      acceptURL ?? appConfig.authenticatedEntryPath,
      errorSearch ? `/sign-in?${errorSearch}` : "/sign-in",
    );
    if (failure !== null) {
      setPending(false);
      setError("auth.error.generic");
    }
  }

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
    // Auth redirects the browser to this URL on success (a full reload) and, for an unverified
    // address, sends the fresh verification link back to it, so it is the accept page itself.
    const verifiedURL = query ? `${appConfig.emailVerifiedPath}&${query}` : undefined;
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
    // One navigation only. With an invite, Better Auth's client has already set
    // `window.location.href` to the accept page; a router navigation as well would start a
    // session fetch that the reload then aborts mid-flight.
    if (invite) return;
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
      {google && (
        <Button type="button" variant="outline" disabled={pending} onClick={onGoogle}>
          {t("auth.google.button")}
        </Button>
      )}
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
