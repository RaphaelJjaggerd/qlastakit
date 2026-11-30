// The accept page behind the invite email's link. Errors show by code (PRD 2.2).
import { Button } from "@qlastakit/ui";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { appConfig } from "@/config/app.config";
import type { MessageKey } from "@/i18n";

const ERROR_KEYS: Record<string, MessageKey> = {
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: "invite.error.notRecipient",
  INVITATION_NOT_FOUND: "invite.error.gone",
  EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION: "invite.error.verify",
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS: "org.error.limit",
};

export function AcceptInvitation({
  id,
  email,
  signedIn,
}: {
  id: string;
  email?: string;
  signedIn: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);

  async function accept() {
    setPending(true);
    setError(null);
    const failure = await router.options.context.sessionSource.acceptInvitation(id);
    setPending(false);
    if (failure !== null) {
      setError(ERROR_KEYS[failure] ?? "invite.error.generic");
      return;
    }
    await router.navigate({ to: appConfig.authenticatedEntryPath });
  }

  if (!signedIn) {
    const search = { invite: id, email };
    return (
      <div className="space-y-4">
        <h1 className="title-display">{t("invite.title")}</h1>
        <p>{t("invite.signedOut")}</p>
        <p className="flex gap-4">
          <Link to="/sign-in" search={search} className="underline">
            {t("auth.signIn.title")}
          </Link>
          <Link to="/sign-up" search={search} className="underline">
            {t("auth.signUp.title")}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="title-display">{t("invite.title")}</h1>
      <p>{t("invite.body")}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
      <Button onClick={accept} disabled={pending}>
        {t("invite.accept")}
      </Button>
    </div>
  );
}
