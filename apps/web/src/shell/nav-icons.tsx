import {
  IconBuilding,
  IconMessageChatbot,
  IconCreditCard,
  IconLayoutDashboard,
  IconLock,
  IconUser,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";

// Map of icon keys to Tabler icons. Add a key here, then use it in navigation.config.
export const navIconConfig = { size: 20, strokeWidth: 1.5 } as const;

export const navigationIconMap = {
  overview: IconLayoutDashboard,
  organization: IconBuilding,
  members: IconUsers,
  billing: IconCreditCard,
  profile: IconUser,
  security: IconLock,
  chat: IconMessageChatbot,
} satisfies Record<string, Icon>;

export type IconKey = keyof typeof navigationIconMap;

export function NavIcon({ icon }: { icon: IconKey }) {
  const Component = navigationIconMap[icon];
  return <Component size={navIconConfig.size} stroke={navIconConfig.strokeWidth} />;
}
