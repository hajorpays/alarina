import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_PEOPLE_PER_ASK, REFERRAL_ASKS, REFERRER_STATUS_LABELS, type AskResult, type AskableCircle, type ReferralAsk, type CircleCoverKey, type ReferralReceived, type ReferralSent, type SuggestablePerson, type TrustedByEntry } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { useLoad } from '@/lib/use-load';
import { radius, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { matches, NoResults, SearchField } from '@/ui/search-field';
import { toast } from '@/ui/toast-store';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { Toggle } from '@/ui/toggle';
import { CircleCover, paletteFor } from '@/features/circle-ui';

interface Person {
  /** `circle:<memberId>` or `trust:<grantId>`, as the API takes it. */
  key: string;
  name: string;
  userId?: string;
  /** "In Book Club" or "Trusts you to match them". */
  detail: string;
}

const ASK_ORDER: ReferralAsk[] = ['MATCH', 'PASS', 'JOIN'];
/** The button: "Ask Tobi for a match". */
const ASK_CTA: Record<ReferralAsk, string> = { MATCH: 'for a match', PASS: 'for a pass', JOIN: 'to invite them' };
/** What the asker sees once it's answered. */
const DONE_LABEL: Record<ReferralAsk, string> = { MATCH: 'They suggested someone', PASS: 'Pass given', JOIN: 'Invited' };

/**
 * Ask a recommender (CLAUDE.md §6.10 B, ADR 0042): pick who needs a match, pick a circle run by
 * a friend (or by a member of your circle), send. It goes straight to that coordinator, who sees
 * an anonymous preview only. Received asks are answered here too.
 */
export default function Refer() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { data, error, setError, reload, refreshing, refresh } = useLoad(async () => {
    const [trustedBy, referrals, people, circles] = await Promise.all([
      api<TrustedByEntry[]>('/trusted-by'),
      api<{ sent: ReferralSent[]; received: ReferralReceived[] }>('/network-referrals'),
      api<SuggestablePerson[]>('/introduction-proposals/people'),
      api<AskableCircle[]>('/network-referrals/circles'),
    ]);
    return { trustedBy, sent: referrals.sent.filter((s) => s.kind === 'MATCHMAKER_REFERRAL'), received: referrals.received, people, circles };
  });
  const [ask, setAsk] = useState<ReferralAsk | null>(null);
  const [who, setWho] = useState<string[]>([]);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [circle, setCircle] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string>();

  async function run<T>(key: string, fn: () => Promise<T>, done?: string) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      haptic.success();
      if (done) toast.success(done);
      await reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(undefined);
    }
  }

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="ask" />;

  // Your circle members, then anyone who made you a trusted matchmaker.
  const photoOf = new Map(data.people.map((p) => [p.ref, p.userId]));
  const people: Person[] = [
    ...data.people.filter((p) => p.via === 'CIRCLE').map((p) => ({ key: p.ref, name: p.name, userId: p.userId, detail: p.circleName ? `In ${p.circleName}` : 'In your circle' })),
    ...data.trustedBy.filter((t) => t.permission === 'TRUSTED_MATCHMAKER').map((t) => ({ key: `trust:${t.id}`, name: t.name, userId: photoOf.get(`trust:${t.id}`), detail: 'Trusts you to match them' })),
  ];
  const picked = people.filter((p) => who.includes(p.key));
  const target = data.circles.find((x) => x.circleId === circle);
  const open = data.received.filter((r) => r.status === 'EXPLORING');
  const ready = !!ask && picked.length > 0 && !!target;
  const shown = people.filter((p) => matches(`${p.name} ${p.detail}`, peopleQuery));
  const full = who.length >= MAX_PEOPLE_PER_ASK;
  // Asking needs someone to ask about and a circle to ask. Say so first, never halfway through.
  const canAsk = people.length > 0 && data.circles.length > 0;

  function toggle(key: string) {
    if (who.includes(key)) return setWho((w) => w.filter((k) => k !== key));
    if (full) {
      haptic.warning();
      toast.info(`You can ask about up to ${MAX_PEOPLE_PER_ASK} people at a time.`);
      return;
    }
    setWho((w) => [...w, key]);
  }

  async function send() {
    if (!ask || !picked.length || !target) return;
    let result: AskResult | undefined;
    const ok = await run('create', async () => {
      result = await api<AskResult>('/network-referrals/ask', { method: 'POST', body: { circleId: target.circleId, people: picked.map((p) => p.key), ask, note: note.trim() || undefined } });
    });
    if (ok && result) {
      toast.success(result.skipped ? `Sent to ${target.ownerName}. ${result.skipped} already asked there, so skipped.` : `Sent to ${target.ownerName}.`);
      setWho([]);
      setCircle(null);
      setNote('');
      setQuery('');
      setPeopleQuery('');
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: 'Ask Around' }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: space.sm, paddingBottom: insets.bottom + 120, gap: space.xl }}>
        {error ? <Banner message={error} /> : null}

        {open.length ? (
          <Section title="Waiting for you" count={open.length}>
            {open.map((r) => (
              <Received
                key={r.id}
                r={r}
                people={data.people}
                circles={data.circles}
                busy={busy}
                onSuggest={(body) => void run(`s-${r.id}`, () => api(`/network-referrals/${r.id}/suggest`, { method: 'POST', body }), 'Suggestion sent.')}
                onForward={(circleId) => void run(`f-${r.id}`, () => api(`/network-referrals/${r.id}/forward`, { method: 'POST', body: { circleId } }), 'Passed on.')}
                onDecline={() => void run(`d-${r.id}`, () => api(`/network-referrals/${r.id}/decline`, { method: 'POST' }))}
                onGrant={() => void run(`g-${r.id}`, () => api(`/network-referrals/${r.id}/grant`, { method: 'POST' }), r.ask === 'PASS' ? 'Pass given for 24 hours.' : 'Invited. They say yes first.')}
              />
            ))}
          </Section>
        ) : null}

        {!canAsk ? <GetReady people={people} hasCircles={data.circles.length > 0} /> : null}

        {canAsk ? (
          <Summary ask={ask} picked={picked} target={target ?? null} />
        ) : null}

        {/* 1. What you're asking for: always one specific thing. */}
        {canAsk ? (
          <Step n={1} title="What do they need?" done={!!ask}>
            <AskTiles value={ask} onPick={setAsk} />
          </Step>
        ) : null}

        {/* 2. Who (up to three) */}
        {canAsk && ask ? (
          <Animated.View entering={FadeIn.duration(220)}>
            <Step n={2} title="Who’s it for?" done={picked.length > 0} trailing={`${who.length} of ${MAX_PEOPLE_PER_ASK}`}>
              {people.length > 8 ? <SearchField value={peopleQuery} onChange={setPeopleQuery} placeholder="Search people" /> : null}
              {shown.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
                  {shown.map((p) => (
                    <Face key={p.key} p={p} on={who.includes(p.key)} dim={full && !who.includes(p.key)} onPress={() => toggle(p.key)} />
                  ))}
                </ScrollView>
              ) : (
                <NoResults query={peopleQuery} />
              )}
            </Step>
          </Animated.View>
        ) : null}

        {/* 3. Which matchmaker's circle (once someone is picked) */}
        {canAsk && ask && picked.length ? (
          <Animated.View entering={FadeIn.duration(220)}>
            <Step n={3} title="Which matchmaker?" done={!!target}>
              {data.circles.length > 5 ? <SearchField value={query} onChange={setQuery} placeholder="Search circles or matchmakers" /> : null}
              <CircleCards circles={data.circles.filter((x) => matches(`${x.name} ${x.ownerName}`, query))} query={query} selected={circle} onPick={(id) => setCircle((k) => (k === id ? null : id))} />
            </Step>
          </Animated.View>
        ) : null}

        {/* A note (optional) */}
        {ready ? (
          <Animated.View entering={FadeIn.duration(220)} style={{ marginHorizontal: space.lg, gap: space.sm }}>
            <Text variant="footnote" weight="700" color="secondaryLabel" style={{ paddingHorizontal: space.xs }}>
              {`ADD A NOTE FOR ${target.ownerName.split(' ')[0]!.toUpperCase()} · OPTIONAL`}
            </Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={400}
              placeholder="What makes them special?"
              placeholderTextColor={c.placeholder}
              style={[typeRamp.body, { minHeight: 92, padding: space.md, borderRadius: 22, borderCurve: 'continuous', backgroundColor: c.surface, color: c.label, textAlignVertical: 'top' }]}
            />
          </Animated.View>
        ) : null}

        {data.sent.length ? (
          <Section title="You asked">
            <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
              {data.sent.map((s, i) => {
                const live = s.status === 'SENT' || s.status === 'OPENED';
                return (
                  <Pressable
                    key={s.id}
                    disabled={!live}
                    onPress={() => confirm('Cancel this ask?', 'It closes straight away.', 'Cancel Ask', () => void run(`r-${s.id}`, () => api(`/network-referrals/${s.id}/revoke`, { method: 'POST' })))}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
                  >
                    <Avatar name={s.subjectName} seed={s.id} size={38} />
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 60, paddingRight: space.md, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
                      <View style={{ flex: 1 }}>
                        <Text variant="headline" weight="700" numberOfLines={1}>
                          {s.subjectName}
                        </Text>
                        <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
                          {[REFERRAL_ASKS[s.ask].title, s.recipientName ? `To ${s.recipientName}` : null, shortDate(s.createdAt)].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Pill text={s.status === 'SUGGESTED' ? DONE_LABEL[s.ask] : s.status === 'OPENED' ? 'Waiting' : REFERRER_STATUS_LABELS[s.status]} tone={s.status === 'SUGGESTED' ? c.green : live ? c.tint : c.secondaryLabel} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Section>
        ) : null}
      </RefreshScroll>

      {/* Send */}
      {canAsk ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + space.md, backgroundColor: c.background, gap: 6 }}>
          <Pressable
            disabled={!ready || busy === 'create'}
            onPress={() => {
              haptic.impact();
              void send();
            }}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready }}
            style={({ pressed }) => ({ height: 54, borderRadius: 27, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: ready ? c.tint : c.fillStrong, opacity: pressed ? 0.88 : 1 })}
          >
            {ready ? <Icon name="send" size={14} color="#FFFFFF" /> : null}
            <Text variant="headline" weight="700" style={{ color: ready ? '#FFFFFF' : c.secondaryLabel }} numberOfLines={1}>
              {busy === 'create' ? 'Sending…' : !ask ? 'Start with step 1' : !picked.length ? 'Now pick who it’s for' : !target ? 'Last step: pick a matchmaker' : `Ask ${target.ownerName} ${ASK_CTA[ask]}`}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Before the steps: what asking needs, shown as the same three-slot picture as the ask itself
 * (the missing pieces dashed), with one tap to each. Shown instead of the steps until both are
 * there, so nobody starts an ask that can't be sent.
 */
function GetReady({ people, hasCircles }: { people: Person[]; hasCircles: boolean }) {
  const c = useColors();
  const hasPeople = people.length > 0;
  const items: { done: boolean; icon: IconName; title: string; body: string; go: () => void }[] = [
    { done: hasPeople, icon: 'people', title: 'A single friend to help', body: 'Bring a single friend into your circle', go: () => router.push('/circles') },
    { done: hasCircles, icon: 'personAdd', title: 'A matchmaker friend', body: 'Add a friend who runs a circle', go: () => router.push('/friends/add') },
  ];
  const dashed = (icon: IconName) => (
    <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.tint }}>
      <Icon name={icon} size={22} color={c.tint} />
    </View>
  );
  return (
    <View style={{ gap: space.md, marginHorizontal: space.lg }}>
      <View style={{ paddingVertical: space.xl, paddingHorizontal: space.lg, gap: space.lg, borderRadius: radius.hero, borderCurve: 'continuous', backgroundColor: c.tintedFill, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {hasPeople ? (
            <View style={{ flexDirection: 'row' }}>
              {people.slice(0, 3).map((p, n) => (
                <View key={p.key} style={{ marginLeft: n ? -24 : 0, borderRadius: 34, borderWidth: 3, borderColor: c.tintedFill }}>
                  <Avatar name={p.name} seed={p.key} size={58} userId={p.userId} />
                </View>
              ))}
            </View>
          ) : (
            dashed('people')
          )}
          <Icon name="arrowRight" size={16} color={c.tint} />
          {hasCircles ? (
            <View style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="people" size={34} color={c.tint} weight="regular" />
            </View>
          ) : (
            dashed('personAdd')
          )}
        </View>
        <View style={{ gap: 6, alignItems: 'center' }}>
          <Text variant="title2" weight="800" align="center">
            Ask another matchmaker
          </Text>
          <Text variant="subheadline" color="secondaryLabel" align="center">
            They can find a match, give a pass or invite your friend in. Two things to get started:
          </Text>
        </View>
      </View>
      {items.map((it, n) => (
        <Pressable
          key={it.title}
          disabled={it.done}
          onPress={() => {
            haptic.tap();
            it.go();
          }}
          accessibilityRole="button"
          accessibilityLabel={it.done ? `${it.title}. Ready` : `${it.title}. ${it.body}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 24, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface, transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          <View style={{ width: 32, alignItems: 'center' }}>
            {it.done ? <Icon name="checkCircle" size={26} color={c.green} /> : <Icon name={it.icon} size={24} color={c.tint} weight="regular" />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption1" weight="800" color="secondaryLabel">
              {`STEP ${n + 1}`}
            </Text>
            <Text variant="headline" weight="800">
              {it.title}
            </Text>
            <Text variant="footnote" color={it.done ? 'green' : 'secondaryLabel'} weight={it.done ? '700' : undefined}>
              {it.done ? 'Ready' : it.body}
            </Text>
          </View>
          {it.done ? null : (
            <Icon name="chevron" size={14} color={c.tertiaryLabel} />
          )}
        </Pressable>
      ))}
    </View>
  );
}

/** Short names for the three asks, on the tiles. */
const ASK_SHORT: Record<ReferralAsk, string> = { MATCH: 'A match', PASS: 'A pass', JOIN: 'An invite' };

/**
 * The ask as it takes shape: what, for whom, to whom. Each slot fills in as you choose, so you
 * always see where you are and what's left.
 */
function Summary({ ask, picked, target }: { ask: ReferralAsk | null; picked: Person[]; target: AskableCircle | null }) {
  const c = useColors();
  const slot = (filled: boolean, n: number, children: React.ReactNode) => (
    <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', borderWidth: filled ? 0 : 1.5, borderStyle: 'dashed', borderColor: c.tint }}>
      {filled ? children : (
        <Text variant="headline" weight="800" style={{ color: c.tint }}>
          {n}
        </Text>
      )}
    </View>
  );
  const label = (text: string, on: boolean) => (
    <Text variant="caption1" weight="700" numberOfLines={1} style={{ color: on ? c.label : c.secondaryLabel, maxWidth: 92, textAlign: 'center' }}>
      {text}
    </Text>
  );
  const arrow = <Icon name="arrowRight" size={13} color={c.tint} />;
  return (
    <View style={{ marginHorizontal: space.lg, paddingVertical: space.lg, paddingHorizontal: space.md, gap: space.md, borderRadius: radius.hero, borderCurve: 'continuous', backgroundColor: c.tintedFill }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-around' }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          {slot(!!ask, 1, ask ? <Icon name={REFERRAL_ASKS[ask].icon as IconName} size={34} color={c.tint} /> : null)}
          {label(ask ? ASK_SHORT[ask] : 'What', !!ask)}
        </View>
        <View style={{ paddingTop: 22 }}>{arrow}</View>
        <View style={{ alignItems: 'center', gap: 6 }}>
          {picked.length ? (
            <View style={{ flexDirection: 'row', height: 56, alignItems: 'center' }}>
              {picked.map((p, i) => (
                <View key={p.key} style={{ marginLeft: i ? -22 : 0, borderRadius: 30, borderWidth: 2.5, borderColor: c.tintedFill }}>
                  <Avatar name={p.name} seed={p.key} size={51} userId={p.userId} />
                </View>
              ))}
            </View>
          ) : (
            slot(false, 2, null)
          )}
          {label(picked.length === 1 ? picked[0]!.name.split(' ')[0]! : picked.length ? `${picked.length} friends` : 'For who', picked.length > 0)}
        </View>
        <View style={{ paddingTop: 22 }}>{arrow}</View>
        <View style={{ alignItems: 'center', gap: 6 }}>
          {target ? (
            <View>
              <CircleCover id={target.circleId} cover={target.cover as CircleCoverKey | null} ringScale={0.3} style={{ width: 56, height: 56, borderRadius: 28 }} />
              {target.ownerPhoto ? (
                <View style={{ position: 'absolute', right: -4, bottom: -4, borderRadius: 14, borderWidth: 2, borderColor: c.tintedFill }}>
                  <PersonPhoto userId={target.ownerId} style={{ width: 24, height: 24, borderRadius: 12 }} />
                </View>
              ) : null}
            </View>
          ) : (
            slot(false, 3, null)
          )}
          {label(target ? target.ownerName.split(' ')[0]! : 'Ask who', !!target)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
        <Icon name="lock" size={11} color={c.tint} />
        <Text variant="caption1" weight="600" color="secondaryLabel">
          They see an anonymous preview first, never a name
        </Text>
      </View>
    </View>
  );
}

/** A numbered step: a coral number (a tick once done), its question, and its choices. */
function Step({ n, title, done, trailing, children }: { n: number; title: string; done: boolean; trailing?: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingHorizontal: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs }}>
        <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
          {done ? <Icon name="checkCircle" size={24} color={c.green} /> : (
            <Text weight="800" style={{ color: c.tint, fontSize: 22, lineHeight: 26 }}>
              {n}
            </Text>
          )}
        </View>
        <Text variant="title3" weight="800" style={{ flex: 1 }}>
          {title}
        </Text>
        {trailing ? (
          <Text variant="footnote" weight="700" color="secondaryLabel">
            {trailing}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** The three asks as big tiles side by side, with a line under them saying what the chosen one means. */
function AskTiles({ value, onPick }: { value: ReferralAsk | null; onPick: (k: ReferralAsk) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {ASK_ORDER.map((k) => {
          const on = value === k;
          const a = REFERRAL_ASKS[k];
          return (
            <Pressable
              key={k}
              onPress={() => {
                haptic.tap();
                onPick(k);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${a.title}. ${a.detail}`}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: space.sm, paddingVertical: space.lg, borderRadius: 24, borderCurve: 'continuous', borderWidth: 2, borderColor: on ? c.tint : 'transparent', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.96 : 1 }] })}
            >
              <Icon name={a.icon as IconName} size={28} color={on ? c.tint : c.label} weight={on ? 'semibold' : 'regular'} />
              <Text variant="subheadline" weight="800" style={{ color: on ? c.tint : c.label }}>
                {ASK_SHORT[k]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="footnote" color="secondaryLabel" align="center">
        {value ? REFERRAL_ASKS[value].detail : 'Pick one. You can ask about up to three friends.'}
      </Text>
    </View>
  );
}

/** Circles you may ask, as cover cards in a row: the circle, and the matchmaker you know. */
function CircleCards({ circles, query, selected, onPick }: { circles: AskableCircle[]; query: string; selected: string | null; onPick: (id: string) => void }) {
  const c = useColors();
  if (!circles.length) return <NoResults query={query} />;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
      {circles.map((x) => {
        const on = selected === x.circleId;
        return (
          <Pressable
            key={x.circleId}
            onPress={() => {
              haptic.tap();
              onPick(x.circleId);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${x.name}, run by ${x.ownerName}`}
            style={({ pressed }) => ({ width: 200, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 2.5, borderColor: on ? c.tint : 'transparent', backgroundColor: c.surface, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <CircleCover id={x.circleId} cover={x.cover as CircleCoverKey | null} ringScale={0.6} style={{ height: 104 }} />
            {on ? (
              <View style={{ position: 'absolute', top: space.sm, right: space.sm, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                <Icon name="check" size={13} color="#FFFFFF" weight="bold" />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md }}>
              <Avatar name={x.ownerName} seed={x.ownerId} size={34} userId={x.ownerPhoto ? x.ownerId : undefined} />
              <View style={{ flex: 1 }}>
                <Text variant="subheadline" weight="800" numberOfLines={1}>
                  {x.ownerName}
                </Text>
                <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
                  {x.name}
                </Text>
              </View>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Section({ title, count, trailing, children }: { title: string; count?: number; trailing?: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingHorizontal: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs }}>
        <Text variant="title3" weight="800">
          {title}
        </Text>
        {count ? (
          <View style={{ minWidth: 22, height: 22, paddingHorizontal: 7, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
            <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
              {count}
            </Text>
          </View>
        ) : null}
        {trailing ? (
          <Text variant="footnote" weight="700" color="secondaryLabel" style={{ marginLeft: 'auto' }}>
            {trailing}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Pill({ text, tone }: { text: string; tone: string }) {
  return (
    <View style={{ height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center', backgroundColor: `${tone}1F` }}>
      <Text variant="caption1" weight="800" style={{ color: tone }}>
        {text}
      </Text>
    </View>
  );
}

/** Their photo where you may see it; otherwise a coloured initial. */
function Avatar({ name, seed, size, userId }: { name: string; seed: string; size: number; userId?: string }) {
  const [a] = paletteFor(seed);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: a }}>
      <Text weight="800" style={{ color: '#FFFFFF', fontSize: size * 0.4 }}>
        {name.trim().charAt(0).toUpperCase() || '·'}
      </Text>
      {userId ? <PersonPhoto userId={userId} style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} /> : null}
    </View>
  );
}

function Face({ p, on, dim, onPress }: { p: Person; on: boolean; dim?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={p.detail ? `${p.name}, ${p.detail}` : p.name}
      style={({ pressed }) => ({ alignItems: 'center', gap: 6, width: 76, opacity: dim ? 0.4 : pressed ? 0.75 : 1 })}
    >
      <View style={{ padding: 3, borderRadius: 37, borderWidth: 2.5, borderColor: on ? c.tint : 'transparent' }}>
        <Avatar name={p.name} seed={p.key} size={60} userId={p.userId} />
        {on ? (
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 2, borderColor: c.background }}>
            <Icon name="check" size={9} color="#FFFFFF" />
          </View>
        ) : null}
      </View>
      <Text variant="footnote" weight={on ? '800' : '600'} numberOfLines={1} style={{ color: on ? c.label : c.secondaryLabel }}>
        {p.name.split(' ')[0]}
      </Text>
    </Pressable>
  );
}

/** Circles you may ask: cover, name, and the recommender you know. Tap to choose. */
function CircleList({ circles, query, selected, onPick }: { circles: AskableCircle[]; query: string; selected: string | null; onPick: (id: string) => void }) {
  const c = useColors();
  if (!circles.length) return <NoResults query={query} />;
  return (
    <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
      {circles.map((x, i) => {
        const on = selected === x.circleId;
        return (
          <Pressable
            key={x.circleId}
            onPress={() => {
              haptic.tap();
              onPick(x.circleId);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${x.name}, run by ${x.ownerName}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, backgroundColor: pressed ? c.surfacePressed : on ? c.tintedFill : 'transparent' })}
          >
            <View>
              <CircleCover id={x.circleId} cover={x.cover as CircleCoverKey | null} ringScale={0.3} style={{ width: 46, height: 46, borderRadius: 14 }} />
              {x.ownerPhoto ? (
                <View style={{ position: 'absolute', right: -5, bottom: -5, borderRadius: 13, borderWidth: 2, borderColor: on ? c.tintedFill : c.surface }}>
                  <PersonPhoto userId={x.ownerId} style={{ width: 22, height: 22, borderRadius: 11 }} />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingRight: space.md, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
              <View style={{ flex: 1 }}>
                <Text variant="headline" weight="700" numberOfLines={1}>
                  {x.name}
                </Text>
                <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
                  {`${x.ownerName} · ${x.how === 'FRIEND' ? 'Friend' : 'In your circle'}`}
                </Text>
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.separator, backgroundColor: on ? c.tint : 'transparent' }}>
                {on ? <Icon name="check" size={10} color="#FFFFFF" /> : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** An ask that came to you: who it's from, their note, the anonymous preview, and your answer. */
function Received({
  r,
  people,
  circles,
  busy,
  onSuggest,
  onForward,
  onDecline,
  onGrant,
}: {
  r: ReferralReceived;
  people: SuggestablePerson[];
  circles: AskableCircle[];
  busy: string | undefined;
  onSuggest: (body: { ref: string; note?: string; showMyName: boolean }) => void;
  onForward: (circleId: string) => void;
  onDecline: () => void;
  onGrant: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [ref, setRef] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [showName, setShowName] = useState(true);
  const [passing, setPassing] = useState(false);
  const [q, setQ] = useState('');
  const request = r.kind === 'PARTICIPANT_REQUEST';
  const matchAsk = request || r.ask === 'MATCH';
  const mine = people.filter((p) => p.via === 'CIRCLE' || p.via === 'TRUSTED_CIRCLE');
  return (
    <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={{ padding: space.md, gap: space.md, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar name={r.fromName} seed={r.id} size={42} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="800" numberOfLines={1}>
            {request ? `${r.fromName} asked for help` : `${r.fromName} asked you`}
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {`Open until ${shortDate(r.expiresAt)}`}
          </Text>
        </View>
      </View>
      {/* Exactly what they're asking for. */}
      {!request ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, paddingRight: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.fill }}>
          <View style={{ width: 30, alignItems: 'center' }}>
            <Icon name={REFERRAL_ASKS[r.ask].icon as IconName} size={20} color={c.tint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="subheadline" weight="700">
              {REFERRAL_ASKS[r.ask].title}
            </Text>
            <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
              {r.circleName ? `${REFERRAL_ASKS[r.ask].detail} · ${r.circleName}` : REFERRAL_ASKS[r.ask].detail}
            </Text>
          </View>
        </View>
      ) : null}
      {r.note ? (
        <Text variant="subheadline" style={{ padding: space.md, borderRadius: radius.lg, backgroundColor: c.fill, lineHeight: 21 }}>
          {`“${r.note}”`}
        </Text>
      ) : null}
      {!request && r.about.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {r.about.map((i, n) => (
            <View key={n} style={{ height: 28, paddingHorizontal: 10, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.tintedFill }}>
              <Text variant="caption1" color="secondaryLabel">
                {i.label}
              </Text>
              <Text variant="caption1" weight="800" style={{ color: c.tint }}>
                {i.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {matchAsk && mine.length ? (
        <>
          <Text variant="footnote" weight="700" color="secondaryLabel">
            Suggest someone
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.md }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.md }}>
            {mine.map((p) => (
              <Face key={p.ref} p={{ key: p.ref, name: p.name, userId: p.userId, detail: '' }} on={ref === p.ref} onPress={() => setRef((k) => (k === p.ref ? null : p.ref))} />
            ))}
          </ScrollView>
        </>
      ) : null}
      {ref ? (
        <>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Why they might get on (both see this)"
            placeholderTextColor={c.placeholder}
            multiline
            maxLength={400}
            style={[typeRamp.subheadline, { minHeight: 56, padding: space.md, borderRadius: radius.lg, backgroundColor: c.fill, color: c.label, textAlignVertical: 'top' }]}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="subheadline" style={{ flex: 1 }}>
              Say it came from me
            </Text>
            <Toggle value={showName} onValueChange={setShowName} />
          </View>
        </>
      ) : null}
      {matchAsk ? (
        <Button title="Suggest" filled disabled={!ref} busy={busy === `s-${r.id}`} onPress={() => ref && onSuggest({ ref, note: note.trim() || undefined, showMyName: showName })} />
      ) : (
        <Button title={r.ask === 'PASS' ? 'Give a 24-hour Pass' : 'Invite Them to Join'} filled busy={busy === `g-${r.id}`} onPress={onGrant} />
      )}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {matchAsk && !request && circles.length ? <Button title="Pass It On" busy={busy === `f-${r.id}`} onPress={() => setPassing(true)} /> : null}
        <Button
          title={matchAsk ? 'I’ll Keep an Eye Out' : 'Not Now'}
          busy={busy === `d-${r.id}`}
          onPress={() => confirm('Close this ask?', `${r.fromName} only sees that it closed.`, 'Close', onDecline)}
        />
      </View>

      <BottomSheet visible={passing} onClose={() => setPassing(false)}>
        <Text variant="title3" weight="800">
          Pass it on to
        </Text>
        {circles.length ? <SearchField value={q} onChange={setQ} placeholder="Search circles or coordinators" /> : null}
        <ScrollView style={{ maxHeight: 360 }}>
          <CircleList
            circles={circles.filter((x) => matches(`${x.name} ${x.ownerName}`, q))}
            query={q}
            selected={null}
            onPick={(id) => {
              setPassing(false);
              const x = circles.find((y) => y.circleId === id);
              // Ask once this sheet has gone: iOS won't show a sheet on top of another modal.
              setTimeout(() => confirm(`Pass it on to ${x?.ownerName ?? 'them'}?`, 'They see the same anonymous preview.', 'Pass It On', () => onForward(id), false), 450);
            }}
          />
        </ScrollView>
      </BottomSheet>
    </Animated.View>
  );
}

function Button({ title, filled, disabled, busy, onPress }: { title: string; filled?: boolean; disabled?: boolean; busy?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, backgroundColor: filled ? (disabled ? c.fillStrong : c.tint) : c.fill, opacity: pressed ? 0.8 : 1 })}
    >
      <Text variant="subheadline" weight="700" numberOfLines={1} style={{ color: filled ? (disabled ? c.secondaryLabel : '#FFFFFF') : c.label }}>
        {busy ? '…' : title}
      </Text>
    </Pressable>
  );
}
