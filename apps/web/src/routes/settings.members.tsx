import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { MembersList } from "@/features/orgs/members-list";

export const Route = createFileRoute("/settings/members")({
  // Members are managed by the owner and admins (PRD 2.3); the API enforces it too.
  ...protect("org-members", ["owner", "admin"], {
    headerKey: "org.members.title",
    container: "contained",
  }),
  component: () => <MembersList />,
});
