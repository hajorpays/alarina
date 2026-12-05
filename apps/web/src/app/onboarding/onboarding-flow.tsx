'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ComponentType } from 'react';
import type { MeResponse, ParticipantView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { FormError } from '@/components/form';
import { Person, type PersonName } from '@/components/art';
import { ChevronLeft } from '@/components/icons';

const ONBOARDING_ART: PersonName[] = ['ada', 'kola', 'zainab', 'tunde', 'ife', 'seun'];
import {
  AboutStep,
  CircleStep,
  IdentityStep,
  IntentionStep,
  InterestsStep,
  PartnerStep,
  PhoneStep,
  PrivacyStep,
  ReviewStep,
  ValuesStep,
  type StepProps,
} from './steps';
import { FormSkeleton } from '@/components/skeleton';

/** The ten progressive steps of CLAUDE.md §6.4. */
const STEPS = [
  { key: 'about', label: 'About you', C: AboutStep },
  { key: 'phone', label: 'Phone', C: PhoneStep },
  { key: 'identity', label: 'Identity', C: IdentityStep },
  { key: 'intention', label: 'Intentions', C: IntentionStep },
  { key: 'partner', label: 'Age and area', C: PartnerStep },
  { key: 'values', label: 'Values and lifestyle', C: ValuesStep },
  { key: 'interests', label: 'Interests', C: InterestsStep },
  { key: 'privacy', label: 'Privacy', C: PrivacyStep },
  { key: 'circle', label: 'Trusted circle', C: CircleStep },
  { key: 'review', label: 'Review', C: null },
] as const satisfies readonly { key: string; label: string; C: ComponentType<StepProps> | null }[];
type StepKey = (typeof STEPS)[number]['key'];

const SECTION_STEP: Record<ParticipantView['missing'][number], StepKey> = {
  basics: 'about',
  matchingDetails: 'about',
  intention: 'intention',
  partner: 'partner',
  lifestyle: 'values',
  // ADR 0034: photos are added in the mobile app.
  photos: 'review',
};

export function OnboardingFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState<ParticipantView>();
  const [me, setMe] = useState<MeResponse>();
  const [error, setError] = useState<string>();

  const requested = params.get('step');
  const index = Math.max(
    0,
    STEPS.findIndex((s) => s.key === requested),
  );
  const step = STEPS[index]!;
  const editing = view?.status === 'ACTIVE';

  useEffect(() => {
    Promise.all([api<ParticipantView>('/participants/me'), api<MeResponse>('/auth/me')])
      .then(([v, m]) => {
        if (v.status === 'NOT_STARTED' || v.status === 'WITHDRAWN') router.replace('/join');
        else {
          setView(v);
          setMe(m);
        }
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/onboarding');
        else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      });
  }, [router]);

  const go = useCallback(
    (key: StepKey) => {
      router.push(`/onboarding?step=${key}`);
      window.scrollTo({ top: 0 });
    },
    [router],
  );

  const advance = useCallback(
    (v?: ParticipantView) => {
      const current = v ?? view;
      if (current?.status === 'ACTIVE') {
        router.push(step.key === 'review' ? '/matchmaking?activated=1' : '/matchmaking');
        return;
      }
      const next = STEPS[index + 1];
      if (next) go(next.key);
    },
    [view, index, step.key, go, router],
  );

  if (!view || !me) {
    return error ? <FormError message={error} /> : <FormSkeleton />;
  }

  const props: StepProps = {
    view,
    me,
    editing,
    onSaved: (v) => {
      setView(v);
      advance(v);
    },
    onContinue: () => advance(),
  };

  return (
    <div className="flex flex-col gap-6">
      {!editing && (
        <nav aria-label="Setup progress" className="flex items-center gap-4">
          <span
            className="size-16 shrink-0 overflow-hidden rounded-[20px] shadow-card ring-2 ring-white"
            aria-hidden="true"
          >
            <Person who={ONBOARDING_ART[index % ONBOARDING_ART.length]!} className="size-full" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-footnote font-semibold text-ink-soft">
              Step {index + 1} of {STEPS.length} · <span className="text-ink">{step.label}</span>
            </p>
            <div className="mt-2 flex gap-1" aria-hidden>
              {STEPS.map((s, i) => (
                <span
                  key={s.key}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${i <= index ? 'bg-coral' : 'bg-sand'}`}
                />
              ))}
            </div>
            {index > 0 && (
              <button
                type="button"
                onClick={() => go(STEPS[index - 1]!.key)}
                className="mt-2 inline-flex items-center gap-0.5 text-subheadline font-semibold text-clay"
              >
                <ChevronLeft size={16} /> Back
              </button>
            )}
          </div>
        </nav>
      )}
      {step.C ? (
        <step.C key={step.key} {...props} />
      ) : (
        <ReviewStep {...props} goTo={(section) => go(SECTION_STEP[section])} />
      )}
    </div>
  );
}
