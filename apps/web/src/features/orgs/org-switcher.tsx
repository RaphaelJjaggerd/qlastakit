// The org switcher (PRD 2.3): lists the user's orgs, makes one active, links to create.
import { IconBuilding, IconCheck, IconPlus } from "@tabler/icons-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SidebarMenuButton,
  useSidebar,
} from "@qlastakit/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ORGS_KEY } from "./keys";

export function OrgSwitcher() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isMobile } = useSidebar();
  const { t } = useTranslation();
  const { sessionSource } = router.options.context;
  const orgs = useQuery({ queryKey: ORGS_KEY, queryFn: () => sessionSource.organizations() });
  const active = orgs.data?.orgs.find((o) => o.id === orgs.data.activeId);

  async function pick(id: string) {
    if ((await sessionSource.setActiveOrganization(id)) !== null) return;
    // Everything loaded under the old org is stale: the roles, and later the org's data.
    await queryClient.invalidateQueries();
    await router.invalidate();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            className="size-10 justify-center rounded-lg bg-rail-foreground/10 p-0 text-sm font-semibold text-rail-foreground"
            aria-label={t("org.switcher.label", { name: active?.name ?? "" })}
          >
            {active ? active.name.slice(0, 1).toUpperCase() : <IconBuilding />}
          </SidebarMenuButton>
        }
      />
      <DropdownMenuContent
        className="min-w-56 rounded-lg"
        side={isMobile ? "bottom" : "right"}
        align="start"
        sideOffset={4}
      >
        {(orgs.data?.orgs ?? []).map((o) => (
          <DropdownMenuItem key={o.id} onClick={() => void pick(o.id)}>
            <span className="flex-1 truncate">{o.name}</span>
            {o.id === active?.id && <IconCheck aria-label={t("org.switcher.current")} />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/organizations/new" />}>
          <IconPlus />
          {t("org.switcher.create")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
