import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { OrgNameForm } from "@/features/orgs/org-name-form";

export const Route = createFileRoute("/settings/organization")({
  // Rename is for the owner and admins (PRD 2.3); the API enforces it too.
  ...protect("org-general", ["owner", "admin"], {
    headerKey: "org.general.title",
    container: "contained",
  }),
  component: () => <OrgNameForm mode="rename" />,
});
