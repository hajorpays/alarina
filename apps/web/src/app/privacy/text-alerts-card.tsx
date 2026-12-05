'use client';

import { useEffect, useState } from 'react';
import { notificationSmsText, type NotificationPreferencesView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, Card } from '@/components/ui';
import { Checkbox, FormError } from '@/components/form';
import { LinesSkeleton } from '@/components/skeleton';

const CHOICES: { key: keyof NotificationPreferencesView; label: string; hint: string }[] = [
  {
    key: 'introductions',
    label: 'Introductions',
    hint: 'Someone is waiting for your answer, or both of you said yes.',
  },
  { key: 'messages', label: 'Messages', hint: 'A message you haven’t read yet.' },
  {
    key: 'account',
    label: 'Your account',
    hint: 'Identity check results, recommendations to accept, requests for your help.',
  },
  {
    key: 'quietHours',
    label: 'Quiet hours',
    hint: 'Nothing between 10pm and 7am; it waits until morning.',
  },
];

/** Out-of-app nudges (ADR 0019): what triggers one, and exactly what the text says. */
export function TextAlertsCard() {
  const [prefs, setPrefs] = useState<NotificationPreferencesView>();
  const [saved, setSaved] = useState<NotificationPreferencesView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  // The link in the text is this site's address; read it after mount to keep hydration stable.
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    api<NotificationPreferencesView>('/notifications/preferences')
      .then((p) => {
        setPrefs(p);
        setSaved(p);
      })
      .catch(() => setError('We couldn’t load your text alert choices.'));
  }, []);

  const changed = prefs && saved && CHOICES.some((c) => prefs[c.key] !== saved[c.key]);

  async function save() {
    if (!prefs) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const next = await api<NotificationPreferencesView>('/notifications/preferences', {
        method: 'PUT',
        body: prefs,
      });
      setPrefs(next);
      setSaved(next);
      setNotice('Saved.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Text alerts</h2>
      <p className="mt-1 text-subheadline text-ink-soft">
        When something needs you and you’re not in the app, we can send a text to your number. Every
        text says exactly this, whatever it is about, so nobody who sees your phone learns anything:
      </p>
      <p className="mt-3 rounded-xl bg-sand p-3 font-mono text-subheadline text-ink">
        {notificationSmsText(origin)}
      </p>
      <p className="mt-3 text-subheadline text-ink-soft">
        At most one text every two hours and three a day. Nothing is sent if you’ve already seen it
        in the app.
      </p>

      <FormError message={error} />
      {prefs ? (
        <div className="mt-4 flex flex-col gap-4">
          {CHOICES.map((c) => (
            <Checkbox
              key={c.key}
              id={`alerts-${c.key}`}
              checked={prefs[c.key]}
              onChange={(v) => setPrefs({ ...prefs, [c.key]: v })}
            >
              <span className="font-medium">{c.label}</span>
              <span className="block text-subheadline text-ink-soft">{c.hint}</span>
            </Checkbox>
          ))}
          <div className="flex items-center gap-3">
            <Button busy={busy} disabled={!changed} onClick={() => void save()}>
              Save choices
            </Button>
            {notice && (
              <span role="status" className="text-subheadline text-sage">
                {notice}
              </span>
            )}
          </div>
        </div>
      ) : (
        !error && <LinesSkeleton />
      )}
    </Card>
  );
}
