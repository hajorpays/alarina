import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import type { MeResponse, ParticipantView } from '@alarina/shared';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import {
  AboutStep,
  IntentionStep,
  InterestsStep,
  PartnerStep,
  PhotosStep,
  ReviewStep,
  StepContext,
  ValuesStep,
  type StepProps,
} from '@/features/onboarding-steps';
import { isStep, STEPS, type StepKey } from '@/features/onboarding';
import { Loading, ErrorState } from '@/ui/primitives';

const COMPONENTS: Record<Exclude<StepKey, 'review'>, (p: StepProps) => React.JSX.Element> = {
  about: AboutStep,
  intention: IntentionStep,
  partner: PartnerStep,
  values: ValuesStep,
  interests: InterestsStep,
  photos: PhotosStep,
};

/**
 * One onboarding step per screen, pushed onto the stack so the system back gesture works.
 * Once active, each step opens on its own as an editor (`?edit=1` is implied by status).
 */
export default function OnboardingStep() {
  const params = useLocalSearchParams<{ step: string }>();
  const step: StepKey = isStep(params.step) ? params.step : 'about';
  const index = STEPS.findIndex((s) => s.key === step);
  const { data, error, reload } = useLoad(async () => {
    const [view, me] = await Promise.all([api<ParticipantView>('/participants/me'), api<MeResponse>('/auth/me')]);
    return { view, me };
  });
  const [fresh, setFresh] = useState<ParticipantView>();

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />;
  const view = fresh ?? data.view;
  const editing = view.status === 'ACTIVE';

  function advance(v: ParticipantView) {
    if (v.status === 'ACTIVE') {
      if (step === 'review') {
        router.dismissAll();
        router.navigate('/discover');
      } else router.back();
      return;
    }
    const next = STEPS[index + 1];
    if (next) router.push(`/onboarding/${next.key}`);
  }

  const props: StepProps = {
    view,
    me: data.me,
    editing,
    onSaved: (v) => {
      setFresh(v);
      advance(v);
    },
    onContinue: () => advance(view),
  };
  const C = step === 'review' ? null : COMPONENTS[step];

  const next = STEPS[index + 1];
  return (
    <StepContext.Provider value={{ index, total: STEPS.length, editing, onSkip: next ? () => router.push(`/onboarding/${next.key}`) : undefined }}>
      <Stack.Screen options={{ headerShown: false }} />
      {C ? <C {...props} /> : <ReviewStep {...props} goTo={(s) => router.push(`/onboarding/${s}`)} />}
    </StepContext.Provider>
  );
}
