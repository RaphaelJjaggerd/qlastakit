import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { ProfileForm } from "@/features/settings/profile-form";

export const Route = createFileRoute("/settings/profile")({
  ...protect("profile", [], { headerKey: "settings.profile.title", container: "contained" }),
  component: Profile,
});

function Profile() {
  const { session } = Route.useRouteContext();
  // The route's before-load sends a signed-out visitor away, so a session exists here.
  return session ? <ProfileForm user={session.user} /> : null;
}
