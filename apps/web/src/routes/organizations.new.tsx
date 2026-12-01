import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { OrgNameForm } from "@/features/orgs/org-name-form";

export const Route = createFileRoute("/organizations/new")({
  ...protect("org-new", [], { headerKey: "org.create.title", container: "contained" }),
  component: () => <OrgNameForm mode="create" />,
});
