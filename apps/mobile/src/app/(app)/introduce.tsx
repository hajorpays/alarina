import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SUGGESTION_STATUS_LABELS, type SuggestablePerson, type SuggestionSummary } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { shortDate } from '@/lib/format';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { BottomSheet } from '@/ui/bottom-sheet';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { Banner, Button, EmptyState, haptic, Loading, Screen, Text, ErrorState } from '@/ui/primitives';
import { paletteFor } from '@/features/circle-ui';
import { PersonPhoto } from '@/ui/kit';
import { Toggle } from '@/ui/toggle';
import { matches, NoResults, SearchField } from '@/ui/search-field';
import { prefs } from '@/lib/storage';

/** Shown once: a member gliding into the first box, so people know they can drag. */
const DRAG_HINT_KEY = 'alarina.introduce.dragHint.v1';
type ViewRef = ComponentRef<typeof View>;
type Rect = { x: number; y: number; w: number; h: number };
type Rects = { root: Rect; s0: Rect; s1: Rect; stage: Rect };
/** 0 or 1: over that box; 2: over the card but not a box; -1: elsewhere. */
function hitTest(r: Rects | null, x: number, y: number): number {
  'worklet';
  if (!r) return -1;
  const inside = (b: Rect, pad: number) => x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
  if (inside(r.s0, 18)) return 0;
  if (inside(r.s1, 18)) return 1;
  if (inside(r.stage, 8)) return 2;
  return -1;
}
const measure = (ref: RefObject<ViewRef | null>) =>
  new Promise<Rect | null>((res) => (ref.current ? ref.current.measureInWindow((x, y, w, h) => res({ x, y, w, h })) : res(null)));

type DragApi = {
  gx: SharedValue<number>;
  gy: SharedValue<number>;
  lift: SharedValue<number>;
  hover: SharedValue<number>;
  rects: SharedValue<Rects | null>;
  start: (p: SuggestablePerson) => void;
  end: (p: SuggestablePerson, x: number, y: number) => void;
};

const PINK = ['#FF7A8A', '#E0457B'] as const;
/** Quick ways to say why; tapping one adds it to the note. */
const REASONS = ['Same sense of humour', 'Both big foodies', 'Love to travel', 'Same values', 'Both so kind', 'Both ambitious', 'Same energy'];
const VIA: Record<SuggestablePerson['via'], string> = { NOMINATION: 'Invited', CIRCLE: 'Your circle', TRUSTED_CIRCLE: 'Trusts you' };

/**
 * Match two members (CLAUDE.md §6.10 A), in two steps: pick two friends from the list (the empty
 * slot that's next is highlighted), then optionally say why. Each of them decides privately, and
 * you only ever see "in progress" or "closed".
 */
export default function Introduce() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { data, error, setError, reload, refreshing, refresh } = useLoad(async () => {
    const [people, mine] = await Promise.all([api<SuggestablePerson[]>('/introduction-proposals/people'), api<SuggestionSummary[]>('/introduction-proposals')]);
    return { people, mine };
  });
  const [pair, setPair] = useState<[SuggestablePerson | null, SuggestablePerson | null]>([null, null]);
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  const [showName, setShowName] = useState(true);
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState<[SuggestablePerson, SuggestablePerson] | null>(null);
  // Once one friend is picked, friends who could never be matched with them are hidden
  // (who each is looking for, genotype, and the other hard rules; the app never says which).
  const anchor = pair[0] && !pair[1] ? pair[0].ref : pair[1] && !pair[0] ? pair[1].ref : null;
  const [misfits, setMisfits] = useState<{ ref: string; refs: Set<string> } | null>(null);
  useEffect(() => {
    if (!anchor) return;
    let live = true;
    api<{ refs: string[] }>(`/introduction-proposals/people/misfits?ref=${encodeURIComponent(anchor)}`)
      .then((r) => live && setMisfits({ ref: anchor, refs: new Set(r.refs) }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [anchor]);

  // Drag a member into a box: hold a row, then drag it up (the boxes fill from the left).
  const rootRef = useRef<ViewRef>(null);
  const stageRef = useRef<ViewRef>(null);
  const slot0 = useRef<ViewRef>(null);
  const slot1 = useRef<ViewRef>(null);
  const firstRow = useRef<ViewRef>(null);
  const rects = useSharedValue<Rects | null>(null);
  const gx = useSharedValue(0);
  const gy = useSharedValue(0);
  const lift = useSharedValue(0);
  const hover = useSharedValue(-1);
  const [ghost, setGhost] = useState<{ p: SuggestablePerson; demo?: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const measureAll = useCallback(async () => {
    const [root, s0, s1, stage] = await Promise.all([measure(rootRef), measure(slot0), measure(slot1), measure(stageRef)]);
    if (!root || !s0 || !s1 || !stage) return null;
    const r = { root, s0, s1, stage };
    rects.set(r);
    return r;
  }, [rects]);

  const place = useCallback((p: SuggestablePerson, target: number) => {
    setPair(([x, y]) => {
      const l = x?.ref === p.ref ? null : x;
      const r = y?.ref === p.ref ? null : y;
      // Over the card but not a box: the next empty box. The left box always fills first.
      let t = target === 2 ? (!l ? 0 : !r ? 1 : 1) : target;
      if (t === 1 && !l) t = 0;
      return t === 0 ? [p, r] : [l, p];
    });
  }, []);

  const drag: DragApi = {
    gx,
    gy,
    lift,
    hover,
    rects,
    start: (p) => {
      haptic.impact();
      setDragging(true);
      setGhost({ p });
      void measureAll();
    },
    end: (p, x, y) => {
      const hit = hitTest(rects.get(), x, y);
      hover.set(-1);
      setDragging(false);
      const r = rects.get();
      if (hit >= 0 && r) {
        haptic.success();
        // Glide into the box it lands in, then settle.
        const pairNow = pair;
        let t = hit === 2 ? (!pairNow[0] || pairNow[0].ref === p.ref ? 0 : !pairNow[1] || pairNow[1].ref === p.ref ? 1 : 1) : hit;
        if (t === 1 && (!pairNow[0] || pairNow[0].ref === p.ref)) t = 0;
        const box = t === 0 ? r.s0 : r.s1;
        gx.set(withTiming(box.x + box.w / 2, { duration: 160, easing: Easing.out(Easing.cubic) }));
        gy.set(withTiming(box.y + box.h / 2 + 24, { duration: 160, easing: Easing.out(Easing.cubic) }));
        lift.set(withDelay(120, withTiming(0, { duration: 140 })));
        place(p, hit);
      } else {
        lift.set(withTiming(0, { duration: 160 }));
      }
      setTimeout(() => setGhost(null), 300);
    },
  };

  // First visit: show how dragging works, once, gently.
  const showHint = !!data && data.people.filter((p) => p.via === 'CIRCLE').length >= 2 && !reduce;
  useEffect(() => {
    if (!showHint) return;
    let live = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    void (async () => {
      if (await prefs.get(DRAG_HINT_KEY).catch(() => '1')) return;
      timers.push(
        setTimeout(async () => {
          const [r, row] = await Promise.all([measureAll(), measure(firstRow)]);
          const who = data?.people.find((p) => p.via === 'CIRCLE');
          if (!live || !r || !row || !who) return;
          await prefs.set(DRAG_HINT_KEY, '1').catch(() => undefined);
          const from = { x: row.x + space.md + 23, y: row.y + row.h / 2 + 24 };
          const to = { x: r.s0.x + r.s0.w / 2, y: r.s0.y + r.s0.h / 2 + 24 };
          gx.set(from.x);
          gy.set(from.y);
          lift.set(0);
          setGhost({ p: who, demo: true });
          const glide = { duration: 900, easing: Easing.inOut(Easing.cubic) };
          lift.set(withSequence(withTiming(1, { duration: 260 }), withDelay(1200, withTiming(0, { duration: 260 }))));
          gx.set(withDelay(420, withTiming(to.x, glide)));
          gy.set(withDelay(420, withTiming(to.y, glide)));
          hover.set(withDelay(1150, withTiming(0, { duration: 0 })));
          timers.push(
            setTimeout(() => {
              hover.set(-1);
              if (live) setGhost(null);
            }, 1900),
          );
        }, 700),
      );
    })();
    return () => {
      live = false;
      timers.forEach(clearTimeout);
    };
  }, [showHint, data, measureAll, gx, gy, lift, hover]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const [a, b] = pair;
  const ready = !!a && !!b;

  const pick = (p: SuggestablePerson) => {
    haptic.tap();
    setPair(([x, y]) => {
      if (x?.ref === p.ref) return [null, y];
      if (y?.ref === p.ref) return [x, null];
      if (!x) return [p, y];
      if (!y) return [x, p];
      return [x, p];
    });
  };
  const addReason = (r: string) => {
    haptic.tap();
    setNote((n) => (n.includes(r) ? n : n.trim() ? `${n.trim()}. ${r}` : r).slice(0, 500));
  };

  async function submit() {
    if (!a || !b) return;
    setBusy('create');
    setError(undefined);
    try {
      await api('/introduction-proposals', { method: 'POST', body: { people: [a.ref, b.ref], note: note.trim() || undefined, showMyName: showName } });
      haptic.success();
      setSent([a, b]);
      setPair([null, null]);
      setNote('');
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  async function withdraw(id: string) {
    setBusy(id);
    try {
      await api(`/introduction-proposals/${id}/withdraw`, { method: 'POST' });
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  async function checkIn(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      const { conversationId } = await api<{ conversationId: string }>(`/introduction-proposals/${id}/check-in`, { method: 'POST' });
      haptic.success();
      router.push(`/chats/${conversationId}`);
      void reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  const hidden = anchor && misfits?.ref === anchor ? misfits.refs : null;
  // Only members who've joined your circle can be matched (ADR 0043). People you invited are
  // shown greyed out below them; everyone else (old trust grants) isn't listed here.
  const members = data.people.filter((p) => p.via === 'CIRCLE');
  const invited = data.people.filter((p) => p.via === 'NOMINATION' && matches(p.name, query));
  const people = members.filter((p) => matches(`${p.name} ${p.circleName ?? ''}`, query) && !hidden?.has(p.ref));
  const anchorName = anchor ? first(a ?? b) : '';
  const picked = (a ? 1 : 0) + (b ? 1 : 0);
  const cta = picked === 0 ? 'Pick two members' : picked === 1 ? 'Pick one more member' : `Match ${first(a)} & ${first(b)}`;

  if (members.length < 2) {
    return (
      <Screen onRefresh={refresh} refreshing={refreshing}>
        <EmptyState
          icon="heart"
          title="Two members who'd click?"
          message={invited.length ? 'You can match people once they’ve joined your circle.' : 'Bring friends into your circle first. Once they’ve joined, match them here.'}
          action={<Button size="medium" title="Invite a Friend" icon="envelope" onPress={() => router.push('/nominate')} />}
        />
      </Screen>
    );
  }

  return (
    <View ref={rootRef} style={{ flex: 1, backgroundColor: c.background }}>
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} scrollEnabled={!dragging} stickyHeaderIndices={[0]} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        {/* The pair you're making: two slots, the next one to fill is highlighted. It stays pinned
            under the header while you scroll the members, so you always see who's picked. */}
        <View style={{ backgroundColor: c.background, paddingTop: space.sm, paddingBottom: space.md }}>
          <Stage a={a} b={b} stageRef={stageRef} s0Ref={slot0} s1Ref={slot1} hover={hover} onClear={(i) => setPair(([x, y]) => (i === 0 ? [null, y] : [x, null]))} />
        </View>
        <View style={{ height: space.sm }} />

        {error ? <Banner message={error} /> : null}

        {/* Step 1: pick */}
        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <StepHead n={1} title="Pick two members" hint={picked === 2 ? 'Tap a name again to swap someone out' : 'Tap a name to add them'} done={picked === 2} />
          {members.length > 5 ? <SearchField value={query} onChange={setQuery} placeholder="Search members" /> : null}
          {hidden?.size ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.xs }}>
              <Icon name="lock" size={11} color={c.tertiaryLabel} />
              <Text variant="caption1" color="tertiaryLabel" style={{ flex: 1 }}>
                {`Showing members who could be a match for ${anchorName}`}
              </Text>
            </View>
          ) : null}
          {people.length ? (
            <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
              {people.map((p, i) => {
                const slot = a?.ref === p.ref ? 1 : b?.ref === p.ref ? 2 : 0;
                return <PersonRow key={p.ref} p={p} slot={slot} first={i === 0} dim={picked === 2 && !slot} onPress={() => pick(p)} drag={drag} rowRef={i === 0 ? firstRow : undefined} />;
              })}
            </View>
          ) : query.trim() ? (
            <NoResults query={query} />
          ) : (
            <Text variant="subheadline" color="secondaryLabel" align="center" style={{ paddingVertical: space.lg }}>
              {`No one here could be a match for ${anchorName} yet.`}
            </Text>
          )}
          {invited.length ? (
            <View style={{ gap: space.sm, marginTop: space.xs }}>
              <Text variant="footnote" weight="700" color="secondaryLabel" style={{ letterSpacing: 0.4, paddingHorizontal: space.xs }}>
                INVITED · NOT IN YOUR CIRCLE YET
              </Text>
              <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
                {invited.map((p, i) => (
                  <InvitedRow key={p.ref} p={p} first={i === 0} />
                ))}
              </View>
            </View>
          ) : null}
          <Pressable onPress={() => router.push('/nominate')} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: space.xs, opacity: pressed ? 0.6 : 1 })}>
            <Icon name="personAdd" size={13} color={c.tint} />
            <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
              Not here? Invite a friend
            </Text>
          </Pressable>
        </View>

        {/* Step 2: why (only once both are picked) */}
        {ready ? (
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(300)} style={{ paddingHorizontal: space.lg, gap: space.md, marginTop: space.xxl }}>
            <StepHead n={2} title="Why they'd click" hint="Optional. Both of them see it." />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
              {REASONS.map((r) => {
                const on = note.includes(r);
                return (
                  <Pressable key={r} onPress={() => addReason(r)} accessibilityRole="button" accessibilityState={{ selected: on }} style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: on ? c.tintedFill : c.surface, opacity: pressed ? 0.7 : 1 })}>
                    {on ? <Icon name="check" size={11} color={c.tint} /> : null}
                    <Text variant="subheadline" weight="600" style={{ color: on ? c.tint : c.label }}>
                      {r}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={500}
              placeholder="Or say it in your own words…"
              placeholderTextColor={c.tertiaryLabel}
              style={{ minHeight: 88, padding: space.md, paddingTop: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, color: c.label, fontSize: 16, textAlignVertical: 'top' }}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface }}>
              <Icon name={showName ? 'eye' : 'eyeSlash'} size={17} color={c.secondaryLabel} />
              <View style={{ flex: 1 }}>
                <Text variant="subheadline" weight="600">
                  Say it came from me
                </Text>
                <Text variant="caption1" color="secondaryLabel">
                  {showName ? 'They see your name' : 'They just see “a friend”'}
                </Text>
              </View>
              <Toggle value={showName} onValueChange={setShowName} accessibilityLabel="Say it came from me" />
            </View>
          </Animated.View>
        ) : null}

        {/* Past matches */}
        {data.mine.length ? (
          <View style={{ marginTop: space.xxl, gap: space.md }}>
            <Text variant="footnote" weight="700" color="secondaryLabel" style={{ marginHorizontal: space.xl, letterSpacing: 0.4 }}>
              YOUR MATCHES
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
              {data.mine.map((s) => {
                const open = s.role === 'INITIATOR' && s.status === 'IN_PROGRESS';
                // A past match you started: "Can I check in?" opens a group chat (ADR 0043).
                const ci = s.checkIn;
                const canAsk = !!ci && (!!ci.open || !ci.nextAt);
                return (
                  <Pressable
                    key={s.id}
                    disabled={(!open && !canAsk) || busy === s.id}
                    onPress={() => (open ? confirm('Withdraw this match?', 'It closes for both of them without saying why.', 'Withdraw', () => void withdraw(s.id)) : void checkIn(s.id))}
                    accessibilityRole={open || canAsk ? 'button' : 'text'}
                    accessibilityHint={canAsk ? (ci?.open ? 'Opens your check-in chat' : 'Asks them if you can check in') : undefined}
                    style={({ pressed }) => ({ width: 168, padding: space.md, gap: space.sm, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface, opacity: pressed ? 0.8 : 1 })}
                  >
                    <View style={{ flexDirection: 'row' }}>
                      <Initial name={s.people[0]} seed={`${s.id}a`} size={40} />
                      <View style={{ marginLeft: -12 }}>
                        <Initial name={s.people[1]} seed={`${s.id}b`} size={40} ring={c.surface} />
                      </View>
                    </View>
                    <Text variant="headline" weight="800" numberOfLines={1}>
                      {`${first(s.people[0])} & ${first(s.people[1])}`}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: s.status === 'IN_PROGRESS' ? c.tint : c.tertiaryLabel }} />
                      <Text variant="footnote" color="secondaryLabel">
                        {SUGGESTION_STATUS_LABELS[s.status]} · {shortDate(s.createdAt)}
                      </Text>
                    </View>
                    {ci ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 32, marginTop: 2, borderRadius: 16, backgroundColor: canAsk ? c.tintedFill : c.fill }}>
                        <Icon name="bubble" size={11} color={canAsk ? c.tint : c.tertiaryLabel} />
                        <Text variant="footnote" weight="600" style={{ color: canAsk ? c.tint : c.tertiaryLabel }}>
                          {busy === s.id ? 'Opening…' : ci.open ? 'Open check-in' : ci.nextAt ? `Again ${shortDate(ci.nextAt)}` : 'Check in'}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: space.xl, marginTop: space.xxl }}>
          <Icon name="lock" size={12} color={c.tertiaryLabel} />
          <Text variant="caption1" color="tertiaryLabel" style={{ flex: 1 }}>
            Each decides privately. You only see &quot;in progress&quot; or &quot;closed&quot;, never a yes or no. A check-in asks them first.
          </Text>
        </View>
      </RefreshScroll>

      {/* Match button: says exactly what's left to do. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: insets.bottom + space.md }}>
        <LinearGradient pointerEvents="none" colors={[`${c.background}00`, c.background]} locations={[0, 0.4]} style={StyleSheet.absoluteFill} />
        <Pressable
          onPress={() => void submit()}
          disabled={!ready || !!busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          style={({ pressed }) => ({ height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: ready ? c.tint : c.fillStrong, opacity: pressed ? 0.88 : 1 })}
        >
          {ready ? <Icon name="heart" size={16} color="#FFFFFF" /> : null}
          <Text variant="headline" weight="700" style={{ color: ready ? '#FFFFFF' : c.secondaryLabel }} numberOfLines={1}>
            {busy === 'create' ? 'Sending…' : cta}
          </Text>
        </Pressable>
      </View>

      {ghost ? <Ghost p={ghost.p} demo={ghost.demo} drag={drag} /> : null}

      <Sent pair={sent} onClose={() => setSent(null)} />
    </View>
  );
}

function first(p: SuggestablePerson | string | null) {
  const name = typeof p === 'string' ? p : (p?.name ?? '');
  return name.split(' ')[0];
}

/** "1  Pick two friends" with a line under it. A check replaces the number once it's done. */
function StepHead({ n, title, hint, done }: { n: number; title: string; hint?: string; done?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? c.green : c.tint }}>
        {done ? <Icon name="check" size={12} color="#FFFFFF" /> : <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>{n}</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="headline" weight="800">
          {title}
        </Text>
        {hint ? (
          <Text variant="footnote" color="secondaryLabel">
            {hint}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The two places the pair goes. The empty one that's next is outlined in coral and says so. */
function Stage({
  a,
  b,
  stageRef,
  s0Ref,
  s1Ref,
  hover,
  onClear,
}: {
  a: SuggestablePerson | null;
  b: SuggestablePerson | null;
  stageRef: RefObject<ViewRef | null>;
  s0Ref: RefObject<ViewRef | null>;
  s1Ref: RefObject<ViewRef | null>;
  hover: SharedValue<number>;
  onClear: (i: 0 | 1) => void;
}) {
  const c = useColors();
  const both = !!a && !!b;
  const next: 0 | 1 | null = !a ? 0 : !b ? 1 : null;
  return (
    <View ref={stageRef} collapsable={false} style={{ marginHorizontal: space.lg, padding: space.lg, gap: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Slot p={a} label="First member" next={next === 0} onClear={() => onClear(0)} boxRef={s0Ref} index={0} hover={hover} nextIndex={next} />
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: both ? c.tint : c.fill }}>
          <Icon name={both ? 'heart' : 'plus'} size={14} color={both ? '#FFFFFF' : c.tertiaryLabel} />
        </View>
        <Slot p={b} label="Second member" next={next === 1} onClear={() => onClear(1)} boxRef={s1Ref} index={1} hover={hover} nextIndex={next} />
      </View>
      <Text variant="subheadline" weight="600" color={both ? 'label' : 'secondaryLabel'} align="center">
        {both ? `${first(a)} and ${first(b)} could be a great match` : next === 0 ? 'Tap or drag a member in' : `Now choose someone for ${first(a)}`}
      </Text>
    </View>
  );
}

function Slot({
  p,
  label,
  next,
  onClear,
  boxRef,
  index,
  hover,
  nextIndex,
}: {
  p: SuggestablePerson | null;
  label: string;
  next: boolean;
  onClear: () => void;
  boxRef: RefObject<ViewRef | null>;
  index: 0 | 1;
  hover: SharedValue<number>;
  nextIndex: 0 | 1 | null;
}) {
  const c = useColors();
  const SIZE = 84;
  // Lights up while someone is dragged over it (or over the card, when it's the next to fill).
  const lit = useAnimatedStyle(() => {
    const h = hover.get();
    const on = h === index || (h === 2 && (nextIndex ?? 1) === index);
    return { opacity: withTiming(on ? 1 : 0, { duration: 140 }), transform: [{ scale: withTiming(on ? 1 : 0.9, { duration: 160 }) }] };
  });
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: space.sm }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -6, width: SIZE + 12, height: SIZE + 12, borderRadius: (SIZE + 12) / 2, borderWidth: 2.5, borderColor: c.tint, backgroundColor: c.tintedFill }, lit]} />
      <Pressable ref={boxRef} collapsable={false} onPress={p ? onClear : undefined} disabled={!p} accessibilityRole="button" accessibilityLabel={p ? `Remove ${p.name}` : label}>
        {p ? (
          <Animated.View key={p.ref} entering={FadeIn.duration(200)}>
            <Initial name={p.name} seed={p.ref} size={SIZE} userId={p.userId} />
            <View style={{ position: 'absolute', right: -2, top: -2, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, borderWidth: 2, borderColor: c.surface }}>
              <Icon name="close" size={9} color={c.background} />
            </View>
          </Animated.View>
        ) : (
          <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2, borderStyle: 'dashed', borderColor: next ? c.tint : c.separator, alignItems: 'center', justifyContent: 'center', backgroundColor: next ? c.tintedFill : 'transparent' }}>
            <Icon name="personAdd" size={22} color={next ? c.tint : c.tertiaryLabel} />
          </View>
        )}
      </Pressable>
      <Text variant="subheadline" weight="700" numberOfLines={1} style={{ color: p ? c.label : next ? c.tint : c.tertiaryLabel }}>
        {p ? first(p) : label}
      </Text>
    </View>
  );
}

/** A friend in the list. The circle on the right fills with 1 or 2 when they're picked. */
function PersonRow({
  p,
  slot,
  first: top,
  dim,
  onPress,
  drag,
  rowRef,
}: {
  p: SuggestablePerson;
  slot: number;
  first: boolean;
  dim: boolean;
  onPress: () => void;
  drag: DragApi;
  rowRef?: RefObject<ViewRef | null>;
}) {
  const c = useColors();
  const on = slot > 0;
  const { gx, gy, lift, hover, rects, start, end } = drag;
  // Hold, then drag: a quick swipe still scrolls the list, and a tap still picks.
  const pan = usePanGesture({
    activateAfterLongPress: 220,
    onActivate: (e) => {
      'worklet';
      gx.set(e.absoluteX);
      gy.set(e.absoluteY);
      lift.set(withTiming(1, { duration: 160 }));
      scheduleOnRN(start, p);
    },
    onUpdate: (e) => {
      'worklet';
      gx.set(e.absoluteX);
      gy.set(e.absoluteY);
      hover.set(hitTest(rects.get(), e.absoluteX, e.absoluteY));
    },
    onDeactivate: (e) => {
      'worklet';
      scheduleOnRN(end, p, e.absoluteX, e.absoluteY);
    },
  });
  return (
    <GestureDetector gesture={pan}>
    <View ref={rowRef} collapsable={false}>
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${p.name}, ${p.circleName ?? VIA[p.via]}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, backgroundColor: pressed ? c.surfacePressed : on ? c.tintedFill : 'transparent', opacity: dim ? 0.5 : 1 })}
    >
      <Initial name={p.name} seed={p.ref} size={46} userId={p.userId} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingRight: space.md, borderTopWidth: top ? 0 : StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="700" numberOfLines={1}>
            {p.name}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {p.circleName ?? VIA[p.via]}
          </Text>
        </View>
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.separator, backgroundColor: on ? c.tint : 'transparent' }}>
          {on ? (
            <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
              {slot}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
    </View>
    </GestureDetector>
  );
}

/** The member you're dragging (or, the first time, the one showing you how), under your finger. */
function Ghost({ p, demo, drag }: { p: SuggestablePerson; demo?: boolean; drag: DragApi }) {
  const c = useColors();
  const { gx, gy, lift, rects } = drag;
  const SIZE = 64;
  const style = useAnimatedStyle(() => {
    const r = rects.get();
    const l = lift.get();
    return {
      opacity: l,
      // Held a little above the finger, so you can see who it is.
      transform: [{ translateX: gx.get() - (r?.root.x ?? 0) - SIZE / 2 }, { translateY: gy.get() - (r?.root.y ?? 0) - SIZE / 2 - 24 * l }, { scale: 0.85 + 0.2 * l }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: SIZE }, style]}>
      <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
        <Initial name={p.name} seed={p.ref} size={SIZE - 6} userId={p.userId} />
      </View>
      {demo ? (
        <View style={{ position: 'absolute', right: -14, bottom: -14, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, borderWidth: 2, borderColor: c.background }}>
          <Icon name="hand" size={15} color={c.background} />
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Someone you invited: shown so you know they're there, but they can't be picked. */
function InvitedRow({ p, first: top }: { p: SuggestablePerson; first: boolean }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={`${p.name}, invited. Can't be matched yet.`} accessibilityState={{ disabled: true }} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, opacity: 0.45 }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fillStrong }}>
        <Text weight="800" style={{ color: c.secondaryLabel, fontSize: 18 }}>
          {p.name.trim().charAt(0).toUpperCase() || '·'}
        </Text>
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingRight: space.md, borderTopWidth: top ? 0 : StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <Text variant="headline" weight="600" numberOfLines={1} style={{ flex: 1 }}>
          {p.name}
        </Text>
        <View style={{ height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center', backgroundColor: c.fill }}>
          <Text variant="caption1" weight="700" color="secondaryLabel">
            Invited
          </Text>
        </View>
      </View>
    </View>
  );
}

function Initial({ name, seed, size, ring, userId }: { name: string; seed: string; size: number; ring?: string; userId?: string }) {
  const [a, b] = paletteFor(seed);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 3 : 0, borderColor: ring }}>
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text weight="800" style={{ color: '#FFFFFF', fontSize: size * 0.4, lineHeight: size * 0.48 }}>
        {name.trim().charAt(0).toUpperCase() || '·'}
      </Text>
      {/* Their photo, where you're allowed to see it; otherwise the initial shows through. */}
      {userId ? <PersonPhoto userId={userId} style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} /> : null}
    </View>
  );
}

/** A small celebration once the match is sent. */
function Sent({ pair, onClose }: { pair: [SuggestablePerson, SuggestablePerson] | null; onClose: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const pull = useSharedValue(0);
  useEffect(() => {
    if (pair) {
      pull.set(0);
      pull.set(withDelay(150, reduce ? withTiming(1, { duration: 1 }) : withSpring(1, { damping: 10, stiffness: 120 })));
    }
  }, [pair, reduce, pull]);
  const l = useAnimatedStyle(() => ({ transform: [{ translateX: -60 + pull.get() * 42 }, { rotate: `${-8 * pull.get()}deg` }] }));
  const r = useAnimatedStyle(() => ({ transform: [{ translateX: 60 - pull.get() * 42 }, { rotate: `${8 * pull.get()}deg` }] }));
  return (
    <BottomSheet visible={!!pair} onClose={onClose}>
        {pair ? (
          <View style={{ paddingTop: space.md, gap: space.md, alignItems: 'center' }}>
            <View style={{ height: 120, width: '100%', alignItems: 'center', justifyContent: 'center' }}>
              <Animated.View entering={FadeIn.delay(400)} style={{ position: 'absolute', width: 150, height: 150, borderRadius: 75, backgroundColor: `${PINK[1]}18` }} />
              <Animated.View style={[{ position: 'absolute' }, l]}>
                <Initial name={pair[0].name} seed={pair[0].ref} size={88} ring={c.background} userId={pair[0].userId} />
              </Animated.View>
              <Animated.View style={[{ position: 'absolute' }, r]}>
                <Initial name={pair[1].name} seed={pair[1].ref} size={88} ring={c.background} userId={pair[1].userId} />
              </Animated.View>
              <Animated.View entering={FadeIn.delay(450).duration(180)} style={{ position: 'absolute', bottom: 0, width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                <LinearGradient colors={PINK} style={StyleSheet.absoluteFill} />
                <Icon name="sparkles" size={15} color="#FFFFFF" />
              </Animated.View>
            </View>
            <Text variant="title2" weight="800" align="center">
              Match sent
            </Text>
            <Text variant="subheadline" color="secondaryLabel" align="center">
              {`${first(pair[0])} and ${first(pair[1])} will each be asked privately once they're ready. Nothing is shared unless both say yes.`}
            </Text>
            <Button title="Done" onPress={onClose} style={{ alignSelf: 'stretch', marginTop: space.sm }} />
          </View>
        ) : null}
    </BottomSheet>
  );
}
