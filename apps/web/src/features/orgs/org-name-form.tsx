// One name field used to create an org and to rename the active one. Errors are shown by
// Better Auth's code, never its text.
import { Button, Input, Label } from "@qlastakit/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { appConfig } from "@/config/app.config";
import type { MessageKey } from "@/i18n";
import { ORGS_KEY } from "./keys";

const ERROR_KEYS: Record<string, MessageKey> = {
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS: "org.error.limit",
};

export function OrgNameForm({ mode }: { mode: "create" | "rename" }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { sessionSource } = router.options.context;
  const orgs = useQuery({ queryKey: ORGS_KEY, queryFn: () => sessionSource.organizations() });
  const active = orgs.data?.orgs.find((o) => o.id === orgs.data.activeId);
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const create = mode === "create";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = new FormData(e.currentTarget).get("name");
    const name = typeof raw === "string" ? raw.trim() : "";
    if (!name || (!create && !active)) return;
    setPending(true);
    setError(null);
    setSaved(false);
    const failure = create
      ? await sessionSource.createOrganization(name)
      : await sessionSource.renameOrganization(active!.id, name);
    setPending(false);
    if (failure !== null) {
      setError(ERROR_KEYS[failure] ?? "org.error.generic");
      return;
    }
    await queryClient.invalidateQueries();
    if (create) {
      // The new org is active, so the roles are reloaded with the route.
      await router.invalidate();
      await router.navigate({ to: appConfig.authenticatedEntryPath });
    } else {
      setSaved(true);
    }
  }

  return (
    <form
      // A new key per active org resets the field when the user switches orgs.
      key={create ? "create" : active?.id}
      onSubmit={onSubmit}
      className="max-w-md space-y-4"
    >
      <div className="space-y-2">
        <Label htmlFor="org-name">{t("org.field.name")}</Label>
        <Input
          id="org-name"
          name="name"
          defaultValue={create ? "" : (active?.name ?? "")}
          maxLength={100}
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
          {t("org.general.saved")}
        </p>
      )}
      <Button type="submit" disabled={pending || (!create && !active)}>
        {t(create ? "org.create.submit" : "org.general.submit")}
      </Button>
    </form>
  );
}
