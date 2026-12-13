import {
  BarChart3,
  Cog,
  Fingerprint,
  LayoutGrid,
  LifeBuoy,
  ScrollText,
  ShieldAlert,
  SlidersHorizontal,
  UserCog,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { IconKey } from '@/lib/nav';

export const NAV_ICONS: Record<IconKey, LucideIcon> = {
  overview: LayoutGrid,
  members: Users,
  safety: ShieldAlert,
  verification: Fingerprint,
  support: LifeBuoy,
  circles: UsersRound,
  analytics: BarChart3,
  operations: SlidersHorizontal,
  audit: ScrollText,
  staff: UserCog,
  settings: Cog,
};
