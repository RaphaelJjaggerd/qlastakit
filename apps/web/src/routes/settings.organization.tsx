import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { OrgLogoUpload } from "@/features/orgs/org-logo-upload";
import { OrgNameForm } from "@/features/orgs/org-name-form";

export const Route = createFileRoute("/settings/organization")({
  // Rename is for the owner and admins (PRD 2.3); the API enforces it too.
  ...protect("org-general", ["owner", "admin"], {
    headerKey: "org.general.title",
    container: "contained",
  }),
  component: () => (
    <div className="max-w-md space-y-6">
      <OrgLogoUpload />
      <OrgNameForm mode="rename" />
    </div>
  ),
});
