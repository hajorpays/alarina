import {
  Activity,
  BarChart3,
  Cog,
  Fingerprint,
  LayoutGrid,
  LifeBuoy,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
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
  recommenders: ShieldCheck,
  safety: ShieldAlert,
  verification: Fingerprint,
  support: LifeBuoy,
  circles: UsersRound,
  analytics: BarChart3,
  operations: SlidersHorizontal,
  system: Activity,
  audit: ScrollText,
  staff: UserCog,
  settings: Cog,
};
