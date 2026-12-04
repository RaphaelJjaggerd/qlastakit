// The active org's logo, on the org general page (owners and admins; the API enforces it too).
import { saveOrgLogoUpload, signOrgLogoUpload } from "@qlastakit/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ImageUpload } from "@/features/uploads/image-upload";
import { ORGS_KEY } from "./keys";

export function OrgLogoUpload() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { sessionSource } = router.options.context;
  const orgs = useQuery({ queryKey: ORGS_KEY, queryFn: () => sessionSource.organizations() });
  const active = orgs.data?.orgs.find((o) => o.id === orgs.data.activeId);
  if (!active) return null;
  return (
    <ImageUpload
      // A new key per active org resets the preview when the user switches orgs.
      key={active.id}
      label={t("org.general.logo")}
      current={active.logo}
      fallback={active.name.slice(0, 2).toUpperCase()}
      sign={async (input) => (await signOrgLogoUpload({ body: input })).data ?? null}
      save={async () => (await saveOrgLogoUpload()).data ?? null}
      onSaved={() => queryClient.invalidateQueries({ queryKey: ORGS_KEY })}
    />
  );
}
