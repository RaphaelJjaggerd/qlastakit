import { createFileRoute } from "@tanstack/react-router";
import { AcceptInvitation } from "@/features/orgs/accept-invitation";

// The invite email's link (PRD 2.3). No access guard: a visitor without a session is sent on
// to sign in or sign up with the invited address, then comes back here to accept.
export const Route = createFileRoute("/accept-invitation/$id")({
  staticData: {
    key: "accept-invitation",
    layout: "auth-side",
    chrome: { container: "gutterless", footer: false },
  },
  validateSearch: (search: Record<string, unknown>): { email?: string } => ({
    ...(typeof search.email === "string" && search.email && { email: search.email }),
  }),
  component: AcceptRoute,
});

function AcceptRoute() {
  const { id } = Route.useParams();
  const { email } = Route.useSearch();
  const { session } = Route.useRouteContext();
  return <AcceptInvitation id={id} email={email} signedIn={session !== null} />;
}
