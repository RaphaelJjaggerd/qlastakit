// The members screen (PRD 2.3): role changes and removal for owners and admins. The API
// enforces who may do what and the one-owner rule; the owner's row simply has no controls.
// Errors are shown by Better Auth's code, never its text.
import { Button } from "@qlastakit/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { MessageKey } from "@/i18n";
import type { MemberSummary } from "@/session";

const MEMBERS_KEY = ["members"] as const;

const ERROR_KEYS: Record<string, MessageKey> = {
  owner_role_fixed: "org.members.error.owner",
};

function roleKey(m: MemberSummary): MessageKey {
  if (m.roles.includes("owner")) return "org.role.owner";
  return m.roles.includes("admin") ? "org.role.admin" : "org.role.member";
}

export function MembersList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { sessionSource } = router.options.context;
  const members = useQuery({ queryKey: MEMBERS_KEY, queryFn: () => sessionSource.members() });
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: Promise<string | null>) {
    setPending(true);
    setError(null);
    const failure = await action;
    setPending(false);
    if (failure !== null) {
      setError(ERROR_KEYS[failure] ?? "org.error.generic");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: MEMBERS_KEY });
  }

  function controls(m: MemberSummary) {
    if (m.roles.includes("owner")) return null;
    const isAdmin = m.roles.includes("admin");
    return (
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            void run(sessionSource.updateMemberRole(m.id, isAdmin ? "member" : "admin"))
          }
        >
          {t(isAdmin ? "org.members.makeMember" : "org.members.makeAdmin", { name: m.name })}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void run(sessionSource.removeMember(m.id))}
        >
          {t("org.members.remove", { name: m.name })}
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
      <ul className="divide-y divide-border rounded-lg border">
        {(members.data ?? []).map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-4 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{m.name}</p>
              <p className="truncate text-sm text-muted-foreground">{m.email}</p>
            </div>
            <span className="text-sm" data-testid={`role-${m.email}`}>
              {t(roleKey(m))}
            </span>
            {controls(m)}
          </li>
        ))}
      </ul>
    </div>
  );
}
