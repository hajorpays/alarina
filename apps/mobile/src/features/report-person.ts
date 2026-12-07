import { REPORT_CATEGORIES, REPORT_CATEGORY_KEYS, type ReportCategory } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { ask, showActionSheet } from '@/ui/action-sheet';
import { haptic } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

/**
 * Report someone you know here (ADR 0053): a friend, a fellow member or your coordinator. Private:
 * they're never told who reported them. Optionally block them too.
 */
export function reportPerson(name: string, userId: string, onDone?: (blocked: boolean) => void) {
  const send = async (category: ReportCategory, block: boolean) => {
    try {
      await api('/reports', { method: 'POST', body: { userId, category, block } });
      haptic.success();
      toast.success(block ? `Reported and blocked. ${name} won't be told.` : `Thanks for telling us. ${name} won't be told.`);
      onDone?.(block);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  showActionSheet(
    `Report ${name}`,
    'What happened? Your report is private.',
    REPORT_CATEGORY_KEYS.map((k) => ({
      label: REPORT_CATEGORIES[k],
      icon: 'flag' as const,
      onPress: () =>
        ask(`Also block ${name}?`, 'You stop seeing each other here, and any chat ends for both of you.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Report Only', onPress: () => void send(k, false) },
          { text: 'Report and Block', style: 'destructive', onPress: () => void send(k, true) },
        ]),
    })),
  );
}
