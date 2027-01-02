import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { cleanWorkTitle, isWorkTitle, WORK_STATUS_KEYS, WORK_STATUSES, WORK_TITLE_ASK, WORK_TITLE_MAX, workComplete, workLine, type ParticipantView, type WorkStatus } from '@alarina/shared';
import { Input } from '@/features/journey-steps';
import { Answer } from '@/features/scene';
import { api, errorMessage } from '@/lib/api';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Button, haptic, Text } from '@/ui/primitives';

export interface WorkAnswer {
  status: WorkStatus | null;
  title: string;
}
export const workReady = (w: WorkAnswer) => workComplete(w.status, w.title) && (!cleanWorkTitle(w.title) || isWorkTitle(cleanWorkTitle(w.title)!));
export const workBody = (w: WorkAnswer) => ({ workStatus: w.status, workTitle: w.status && WORK_TITLE_ASK[w.status] ? cleanWorkTitle(w.title) : null });

/** What you do (ADR 0084): one tap, then a few words. Never your employer or what you earn. */
export function WorkQuestion({ value, onChange }: { value: WorkAnswer; onChange: (w: WorkAnswer) => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const ask = value.status ? WORK_TITLE_ASK[value.status] : null;
  const bad = !!ask && value.title.trim().length > 2 && !isWorkTitle(cleanWorkTitle(value.title)!);
  return (
    <View style={{ gap: 12 }}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {WORK_STATUS_KEYS.map((k) => (
          <Answer
            key={k}
            ch={{ key: k, label: WORK_STATUSES[k] }}
            chip
            multi={false}
            on={value.status === k}
            onPress={() => {
              haptic.tap();
              onChange({ status: k, title: k === value.status ? value.title : '' });
            }}
          />
        ))}
      </View>
      {ask ? (
        <Animated.View key={value.status} entering={reduce ? undefined : FadeIn.duration(180)} style={{ gap: 6 }}>
          <Input value={value.title} onChange={(title) => onChange({ ...value, title })} placeholder={`${ask.label} e.g. ${ask.example}`} maxLength={WORK_TITLE_MAX} />
          {bad ? (
            <Text variant="footnote" weight="600" style={{ color: c.red }}>
              Just a few words, without links or numbers.
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The same question, from You. */
export function WorkSheet({ open, view, onClose, onSaved }: { open: boolean; view: ParticipantView; onClose: () => void; onSaved: (v: ParticipantView) => void }) {
  return (
    <BottomSheet visible={open} onClose={onClose}>
      {open ? <Editor view={view} onClose={onClose} onSaved={onSaved} /> : null}
    </BottomSheet>
  );
}

function Editor({ view, onClose, onSaved }: { view: ParticipantView; onClose: () => void; onSaved: (v: ParticipantView) => void }) {
  const c = useColors();
  const [w, setW] = useState<WorkAnswer>({ status: view.work?.status ?? null, title: view.work?.title ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const line = w.status && workReady(w) ? workLine({ status: w.status, title: w.title }) : null;
  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api<ParticipantView>('/participants/me/basics', { method: 'PATCH', body: workBody(w) }));
      haptic.success();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: space.lg, paddingTop: space.xs }}>
      <View style={{ gap: 4 }}>
        <Text weight="800" style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.7, fontFamily: rounded }}>
          Your work
        </Text>
        <Text variant="subheadline" color="secondaryLabel" numberOfLines={1}>
          {line ? `Your profile will say “${line}”.` : 'On your profile. No need to name a company.'}
        </Text>
      </View>
      <WorkQuestion value={w} onChange={setW} />
      {error ? (
        <Text variant="footnote" weight="600" style={{ color: c.red }}>
          {error}
        </Text>
      ) : null}
      <Button title="Save" busy={busy} disabled={!workReady(w)} onPress={() => void save()} />
    </View>
  );
}
