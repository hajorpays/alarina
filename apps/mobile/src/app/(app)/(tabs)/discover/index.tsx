import { timeOfDay } from '@/lib/format';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Liquid } from '@/ui/motion';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { companionFor, type DiscoverPass, type DiscoverView, type InterestResult, type ParticipantView, type PersonCard, type ReceivedRecommendation } from '@alarina/shared';
import { api, ApiError, errorMessage } from '@/lib/api';
import { loadLater, markSwipeHintSeen, saveLater, swipeHintSeen, takeFront } from '@/lib/deck';
import { rememberPeople } from '@/lib/people';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, GlassButton, MODELS, PersonPhoto, TabHeader } from '@/ui/kit';

import { Glow } from '@/ui/glow';
import { toast } from '@/ui/toast-store';
import { Banner, Button, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { MatchSheet } from '@/features/match-sheet';
import { TourTarget, useTour } from '@/features/tour';
import { SetupHero } from '@/features/setup-hero';
import { OpeningSoon } from '@/features/founding';
import { RecommenderHome } from '@/features/recommender-home';
import { CircleCover } from '@/features/circle-ui';
import { untilDate } from '@/features/circle-cards';
import { NextCard, SwipeCard, type SwipeDir, type SwipeHandle } from '@/features/swipe-deck';
import { confirmBeOpen } from '@/features/open-switch';
import { BestFitSheet, bestFitAsked, markBestFitAsked } from '@/features/best-fit';
import { DailyBestFit } from '@/features/daily-best-fit';
import { NearYouCircles } from '@/features/near-you';
import { Mascot, mascotName } from '@/ui/mascot';
import { syncPassActivity } from '@/lib/pass-activity';
import { isPlusRequired, refreshPlus, usePlus, type PlusFeature } from '@/lib/plus';
import { PlusSheet } from '@/features/plus-sheet';
import { useInvite } from '@/lib/invite';
import { loadLaunch } from '@/lib/launch';
import { track } from '@/lib/telemetry';

/** Whether the last Discover load was for someone who helps friends (picks the loading shape). */
let lastHelper = false;

const discoverPath = (circle: string | null) => (circle ? `/discover?circle=${encodeURIComponent(circle)}` : '/discover');

/** Circles where you closed the companion's "Want my pick?" card, while the app stays open. */

/**
 * Discover (ADR 0031, 0034): people in the circles you can browse, then open singles who fit if
 * you chose to be open, one card at a time. Swipe right for Interested, left for Not now, up for Maybe later. A "Not now" is never
 * shown to anyone and can be taken back for a day (Undo, Second thoughts).
 */
export default function Discover() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useScreen();
  const deckBox = useRef<ComponentRef<typeof View>>(null);
  const [deckTop, setDeckTop] = useState(0);
  const params = useLocalSearchParams<{ circle?: string }>();
  // A circle opened from the Circles tab, until you pick another one here.
  const [pick, setPick] = useState<{ id: string | null; from?: string }>();
  const wanted = pick && pick.from === params.circle ? pick.id : (params.circle ?? null);
  const { data, setData, error, setError, reload, refreshing, refresh } = useLoad(async () => {
    const [discover, me] = await Promise.all([api<DiscoverView>(discoverPath(wanted)), api<ParticipantView>('/participants/me')]);
    const front = takeFront();
    if (front.length) discover.cards.sort((a, b) => rank(front, b.userId) - rank(front, a.userId));
    rememberPeople(discover.cards);
    lastHelper = me.recommenderOnly;
    if (discover.founding) await loadLaunch().catch(() => undefined);
    return { discover, me };
  });
  const [match, setMatch] = useState<{ person: PersonCard; conversationId: string | null } | null>(null);
  const [later, setLater] = useState<string[]>([]);
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [lastNotNow, setLastNotNow] = useState<PersonCard | null>(null);
  // Closing the companion's card hides it for that circle until the app is next opened.
  const [note, setNote] = useState<string>();
  const deckRef = useRef<SwipeHandle>(null);
  // MyAlárinà Plus (ADR 0065): undo a Not now and unlimited Interested open the one Plus sheet.
  const plus = usePlus();
  const invite = useInvite();
  const [plusSheet, setPlusSheet] = useState<PlusFeature | null>(null);

  const [hint, setHint] = useState(false);
  useEffect(() => {
    void loadLater().then(setLater);
    void swipeHintSeen().then((seen) => setHint(!seen));
  }, []);
  const hintDone = () => {
    setHint(false);
    markSwipeHintSeen();
  };

  // Keep the Dynamic Island countdown in step with what's left (only when viewing every circle).
  const allPasses = data && !data.discover.circleId ? data.discover.passes : null;
  useEffect(() => {
    if (allPasses) syncPassActivity(allPasses);
  }, [allPasses]);

  // A new pass: before browsing, offer to point out who fits best (once per pass, on this phone).
  const [best, setBest] = useState<{ circle: { id: string; name: string }; ask: boolean } | null>(null);
  const freshPass = data?.me.status === 'ACTIVE' ? data.discover.passes.find((p) => p.kind !== 'MEMBER' && p.left > 1) : undefined;
  const freshId = freshPass?.id;
  useEffect(() => {
    if (!freshPass || !freshId) return;
    let live = true;
    void bestFitAsked(freshId).then((asked) => {
      if (!live || asked) return;
      void markBestFitAsked(freshId);
      setTimeout(() => live && setBest({ circle: { id: freshPass.circleId, name: freshPass.circleName }, ask: true }), 600);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per pass
  }, [freshId]);

  // The app tour, once (ADR 0035): for matchmakers straight away, for singles once they're set
  // up (never in the middle of setup). It fits what each can do.
  const tour = useTour();
  const helper = !!data?.me.recommenderOnly;
  const ready = !!data && (helper || (data.me.status === 'ACTIVE' && data.me.photos.length > 0));
  const hasPeople = !!data && data.discover.cards.length > 0;
  useEffect(() => {
    if (ready) tour.offer({ helper, people: hasPeople, active: !helper });
  }, [ready, helper, hasPeople, tour]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind={lastHelper ? 'helper' : 'discover'} />;
  const { discover, me } = data;
  const passes = discover.passes;
  const cards = discover.cards;
  const savedIds = later.filter((id) => cards.some((x) => x.userId === id));
  const saved = savedIds.map((id) => cards.find((x) => x.userId === id)!);
  const main = cards.filter((x) => !later.includes(x.userId));
  const deck = reviewing ? [...saved.filter((x) => !snoozed.includes(x.userId)), ...main] : main;
  const card = deck[0];
  const next = deck[1];
  const selected = passes.find((p) => p.circleId === discover.circleId) ?? null;
  const fitTarget = selected ?? (passes.length === 1 ? passes[0] : null);
  const passOf = (p: PersonCard) => passes.find((x) => x.circleId === p.circleId);
  // Only for the hint line. Interested stays tappable at the limit: someone who already likes you
  // can always be answered (the server says DAILY_LIMIT for anyone else, ADR 0065 §1).
  const canLike = discover.interestsLeft > 0;
  const hasPlus = !!plus?.plus;
  // Undo is Plus: shown to Plus members, and as an offer while the paywall is on.
  const canUndo = hasPlus || !!plus?.paywall;
  const offerOrRun = (feature: PlusFeature, run: () => void) => {
    if (hasPlus) return run();
    haptic.tap();
    setPlusSheet(feature);
  };
  const skipped = () => offerOrRun('UNDO', () => router.push('/discover/not-now'));

  const persistLater = (ids: string[]) => {
    setLater(ids);
    saveLater(ids);
  };
  /** The clock chip: your "Maybe later" people first, or (tapped again) back to the usual deck. */
  const review = () => {
    haptic.tap();
    setSnoozed([]);
    setReviewing((on) => !on);
  };

  async function choose(id: string | null) {
    if (id === discover.circleId) return;
    haptic.tap();
    setPick({ id, from: params.circle });
    try {
      const nextView = await api<DiscoverView>(discoverPath(id));
      rememberPeople(nextView.cards);
      setData((d) => d && { ...d, discover: nextView });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  /** Put a card back (an Undo, or a request that failed). */
  const restore = (person: PersonCard, liked: boolean) =>
    setData((d) =>
      d && {
        ...d,
        discover: {
          ...d.discover,
          cards: [person, ...d.discover.cards.filter((x) => x.userId !== person.userId)],
          passes: d.discover.passes.map((p) => (p.circleId === person.circleId ? { ...p, left: p.left + 1 } : p)),
          interestsLeft: liked ? d.discover.interestsLeft + 1 : d.discover.interestsLeft,
        },
      },
    );

  /** A card left the deck: send the answer (or keep it for later). */
  async function decide(person: PersonCard, dir: SwipeDir) {
    setNote(undefined);
    if (hint) hintDone();
    if (dir === 'up') {
      persistLater([...later.filter((id) => id !== person.userId), person.userId]);
      setSnoozed((s) => [...s, person.userId]);
      return;
    }
    const liked = dir === 'right';
    if (later.includes(person.userId)) persistLater(later.filter((id) => id !== person.userId));
    setLastNotNow(liked ? null : person);
    setData((d) =>
      d && {
        ...d,
        discover: {
          ...d.discover,
          cards: d.discover.cards.filter((x) => x.userId !== person.userId),
          passes: d.discover.passes.map((p) => (p.circleId === person.circleId ? { ...p, left: Math.max(0, p.left - 1) } : p)),
          interestsLeft: liked ? Math.max(0, d.discover.interestsLeft - 1) : d.discover.interestsLeft,
        },
      },
    );
    try {
      const res = await api<InterestResult>(`/discover/${person.userId}`, {
        method: 'POST',
        body: { circleId: person.circleId, action: liked ? 'INTERESTED' : 'NOT_NOW' },
      });
      if (liked) track('interested_sent', { matched: !!res.matched, from: 'discover' });
      if (res.matched) {
        haptic.success();
        setMatch({ person, conversationId: res.conversationId });
      }
    } catch (e) {
      restore(person, liked);
      if (!liked) setLastNotNow(null);
      if (e instanceof ApiError && e.code === 'DAILY_LIMIT') return blocked();
      setError(errorMessage(e));
    }
  }

  async function undo() {
    const person = lastNotNow;
    if (!person) return;
    if (!hasPlus) return setPlusSheet('UNDO');
    setLastNotNow(null);
    try {
      await api(`/discover/${person.userId}/undo`, { method: 'POST' });
      haptic.success();
      restore(person, false);
    } catch (e) {
      if (isPlusRequired(e)) {
        void refreshPlus().catch(() => undefined);
        setLastNotNow(person);
        return setPlusSheet('UNDO');
      }
      setError(errorMessage(e));
    }
  }

  // Out of Interested: offer "bring a friend, you both get more" first, not a payment (ADR 0071).
  const blocked = () => {
    haptic.warning();
    setNote('You’ve used today’s Interested. More tomorrow.');
    if (hasPlus) return;
    if (invite?.bonus) router.push({ pathname: '/invite', params: { moment: 'limit' } });
    else setPlusSheet('MORE_INTERESTED');
  };
  const openProfile = (p: PersonCard) => router.push({ pathname: '/person/[id]', params: { id: p.userId, from: 'discover' } });

  const deckWidth = width - space.lg * 2;
  const showFit = !!(fitTarget && fitTarget.left > 1 && card);
  // Your companion is the opposite gender to you (ADR 0039): Obi for women, Phebe for men.
  const guide = mascotName(companionFor(data?.me.gender).name);
  const top = passes.length > 1 ? 62 : 26;
  // As tall as the screen allows: the buttons overlap the card's bottom edge, and the tab bar sits below.
  // Measured, not guessed: from where the deck starts down to the tab bar, minus the buttons' overhang.
  // On iOS the screen runs under the tab bar and the bottom safe area already includes it.
  const tabBar = Platform.OS === 'ios' ? insets.bottom : insets.bottom + 80;
  // Under the buttons: their labels and the "left today" line.
  const below = 40;
  const cardHeight = deckTop ? Math.max(380, height - deckTop - tabBar - 38 - 6 - below) : Math.max(380, height - insets.top - 88 - top - tabBar - 46 - below);

  // Re-measured from the deck's container too: when something above it appears or goes (the
  // best-fit bar, pass tabs) the deck moves without changing size, so its own onLayout doesn't
  // fire and the buttons would slide under the tab bar.
  function measureDeck() {
    deckBox.current?.measureInWindow((_x, y) => {
      if (y > 0) setDeckTop((t) => (Math.abs(y - t) > 1 ? y : t));
    });
  }

  const pills = (p: PersonCard) => {
    const ps = passOf(p);
    return (
      <>
        {ps ? (
          <View style={{ position: 'absolute', top: space.xl, left: space.lg, maxWidth: '58%' }} pointerEvents="none">
            <Glass onPhoto style={{ borderRadius: radius.capsule, paddingLeft: 4, paddingRight: 12, height: 30, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <CircleCover id={ps.circleId} cover={ps.cover} ringScale={0.15} style={{ width: 22, height: 22, borderRadius: 11 }} />
              <Text variant="footnote" weight="700" numberOfLines={1} style={{ color: '#FFFFFF', flexShrink: 1 }}>
                {ps.circleName}
              </Text>
            </Glass>
          </View>
        ) : null}
        {p.newcomer ? <NewcomerRibbon welcomedBy={p.newcomer.welcomedBy} /> : null}
        {/* Plus: someone you said Not now to a while ago, back once. Only you see this. */}
        {p.secondLook && !p.newcomer ? (
          <View style={{ position: 'absolute', top: space.xl + (ps ? 38 : 0), left: space.lg }} pointerEvents="none">
            <Glass onPhoto style={{ borderRadius: radius.capsule, paddingHorizontal: 12, height: 30, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="undo" size={12} color="#FFFFFF" />
              <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
                A second look
              </Text>
            </Glass>
          </View>
        ) : null}
        {p.intention ? (
          <View style={{ position: 'absolute', top: space.xl, right: space.lg, maxWidth: '40%' }} pointerEvents="none">
            <Glass onPhoto style={{ borderRadius: radius.capsule, paddingHorizontal: 12, height: 30, justifyContent: 'center' }}>
              <Text variant="footnote" weight="700" numberOfLines={1} style={{ color: '#FFFFFF' }}>
                {p.intention}
              </Text>
            </Glass>
          </View>
        ) : null}
        {/* "Active recently" (ADR 0081): two coarse steps, never a live dot or a time. */}
        {p.active ? (
          <View style={{ position: 'absolute', top: space.xl + (p.intention ? 38 : 0), right: space.lg }} pointerEvents="none">
            <Glass onPhoto style={{ borderRadius: radius.capsule, paddingHorizontal: 12, height: 30, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {p.active === 'TODAY' ? <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#34D399' }} /> : null}
              <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
                {p.active === 'TODAY' ? 'Active today' : 'Active this week'}
              </Text>
            </Glass>
          </View>
        ) : null}
      </>
    );
  };

  // Founding Circles (ADR 0083) brings its own title, so the page opens straight on the cards.
  const founding = !!discover.founding && (me.recommenderOnly || (me.status === 'ACTIVE' && !!me.photos.length && !card && !saved.length && !passes.some((p) => p.left > 0)));

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {founding ? null : <TabHeader
        title="Discover"
        trailing={
          me.status === 'ACTIVE' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {savedIds.length ? (
                <Pressable
                  onPress={review}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reviewing }}
                  accessibilityLabel={reviewing ? `Showing ${savedIds.length} saved for later first. Tap to put them back.` : `${savedIds.length} saved for later. Tap to see them first.`}
                >
                  {reviewing ? (
                    <View style={{ borderRadius: radius.capsule, paddingLeft: 12, paddingRight: 8, height: 36, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: AMBER_DARK }}>
                      <Icon name="clock" size={13} color="#FFFFFF" />
                      <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                        {savedIds.length}
                      </Text>
                      <Icon name="close" size={13} color="#FFFFFF" />
                    </View>
                  ) : (
                    <Glass style={{ borderRadius: radius.capsule, paddingHorizontal: 12, height: 36, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name="clock" size={13} color={AMBER_DARK} />
                      <Text variant="subheadline" weight="700">
                        {savedIds.length}
                      </Text>
                    </Glass>
                  )}
                </Pressable>
              ) : null}
              {(passes.length || discover.open) && canUndo ? <GlassButton icon="list" label="People You Skipped" size={36} onPress={skipped} /> : null}
            </View>
          ) : undefined
        }
      />}
      {error ? <Banner message={error} /> : null}

      {me.recommenderOnly ? (
        <RecommenderHome founding={founding} />
      ) : me.status !== 'ACTIVE' ? (
        <SetupHero view={me} />
      ) : !me.photos.length ? (
        <PhotoGate />
      ) : founding ? (
        <OpeningSoon me={me} met={passes.length > 0} onChanged={() => void reload()} onRefresh={refresh} refreshing={refreshing} />
      ) : !passes.length && !discover.open && !(discover.founding && card) ? (
        <GetStarted state={me.state} pool={me.pool} canBeOpen={me.canBeOpen} onOpened={() => void reload()} onRefresh={refresh} refreshing={refreshing} />
      ) : (
        <>
          {passes.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm }} style={{ flexGrow: 0 }}>
              <CircleTab title="All circles" subtitle={`${passes.length} passes`} on={!discover.circleId} onPress={() => void choose(null)} />
              {passes.map((p) => (
                <CircleTab key={p.id} pass={p} title={p.circleName} subtitle={`${p.kind === 'MEMBER' ? 'Member' : p.kind === 'VISITOR' ? 'Visiting' : p.kind === 'SISTER' ? 'Sister circle' : `${p.ownerName}'s pass`} · ${p.left ? `${p.left} new` : 'seen all'}`} on={discover.circleId === p.circleId} onPress={() => void choose(p.circleId)} />
              ))}
            </ScrollView>
          ) : null}
          {!discover.circleId ? <DailyBestFit onAnswered={() => void reload()} /> : null}
          {/* One quiet line: where you're browsing. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingBottom: space.sm, minHeight: 28 }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {!passes.length && discover.open ? (
                <>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.green }} />
                  <Text variant="footnote" weight="700" color="secondaryLabel">
                    You’re open
                  </Text>
                </>
              ) : (selected ?? (passes.length === 1 ? passes[0] : null)) ? (
                <Text variant="footnote" color="secondaryLabel" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {(() => {
                    const p = (selected ?? passes[0])!;
                    if (p.kind === 'MEMBER' || !p.expiresAt) return `You're a member · ${p.circleName}`;
                    if (p.kind === 'VISITOR') return `Browse pass · ${p.circleName} until ${timeOfDay(p.expiresAt)}`;
                    if (p.kind === 'SISTER') return `Sister circle · ${p.circleName} until ${untilDate(p.expiresAt)}`;
                    return `${p.ownerName}'s pass · ${p.circleName} until ${untilDate(p.expiresAt)}`;
                  })()}
                </Text>
              ) : null}
            </View>
            {/* Best fit (ADR 0042): your companion offers a pick, up here so it never covers a photo.
                For the circle you're looking at, while there are at least two people to choose between. */}
            {showFit && fitTarget ? (
              <Pressable
                onPress={() => {
                  haptic.tap();
                  setBest({ circle: { id: fitTarget.circleId, name: fitTarget.circleName }, ask: false });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${guide}: pick for me. Find your best fit in ${fitTarget.circleName}.`}
                hitSlop={6}
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                <Glass style={{ borderRadius: radius.capsule, paddingLeft: 3, paddingRight: 12, height: 32, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Mascot name={guide} size={26} mood="happy" still />
                  <Text variant="footnote" weight="800" style={{ color: c.tint }}>
                    Pick for me
                  </Text>
                </Glass>
              </Pressable>
            ) : null}
          </View>

          {card ? (
            <View onLayout={measureDeck} style={{ flex: 1, paddingHorizontal: space.lg }}>
              <TourTarget id="discover.deck">
              <View
                ref={deckBox}
                onLayout={measureDeck}
                style={{ width: deckWidth, height: cardHeight }}
              >
                {next ? <NextCard key={`n-${next.userId}`} card={next} width={deckWidth} height={cardHeight} bottomInset={34} /> : null}
                <SwipeCard
                  key={card.userId}
                  ref={deckRef}
                  card={card}
                  width={deckWidth}
                  height={cardHeight}
                  canLike
                  onSwiped={(dir) => void decide(card, dir)}
                  onBlocked={blocked}
                  extra={pills(card)}
                  hint={hint}
                  onHintDone={hintDone}
                  onOpen={() => openProfile(card)}
                  bottomInset={34}
                />
              </View>
              </TourTarget>

              <View style={{ alignItems: 'center', marginTop: -38, zIndex: 2 }}>
              <TourTarget id="discover.actions">
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: space.xl }}>
                {/* Three clear choices, each named under its button (no icon to decode). */}
                <RoundButton icon="close" label="Not Now" caption="Not Now" size={60} color={c.label} onPress={() => deckRef.current?.swipe('left')} />
                <RoundButton icon="heart" label="Interested" caption="Interested" size={76} solid color={c.tint} onPress={() => deckRef.current?.swipe('right')} />
                <RoundButton icon="clock" label="Save for Later" caption="Later" size={60} color={AMBER_DARK} onPress={() => deckRef.current?.swipe('up')} />
              </View>
              </TourTarget>
              </View>
              {/* How many Interested are left today, and Undo right after a Not now. */}
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.sm, marginTop: 6, minHeight: 22 }}>
                {!canLike && !hasPlus && invite?.bonus ? (
                  <Text variant="footnote" weight="700" align="center" style={{ color: c.tint }} onPress={blocked} accessibilityRole="button">
                    {`Out of Interested · Invite a friend for ${invite.bonus} more`}
                  </Text>
                ) : (
                  <Text variant="footnote" color="secondaryLabel" align="center" onPress={!canLike && !hasPlus ? () => setPlusSheet('MORE_INTERESTED') : undefined}>
                    {note ?? (hasPlus && discover.interestsLeft > 10 ? 'Interested as often as you like' : canLike ? `${discover.interestsLeft} Interested left today` : 'You’ve used today’s Interested. More tomorrow.')}
                  </Text>
                )}
                {lastNotNow && canUndo ? (
                  <Pressable
                    onPress={() => void undo()}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Undo Not now on ${lastNotNow.firstName}`}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.5 : 1 })}
                  >
                    <Text variant="footnote" color="tertiaryLabel">·</Text>
                    <Icon name="undo" size={12} color={c.tint} />
                    <Text variant="footnote" weight="700" style={{ color: c.tint }}>Undo</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : saved.length ? (
            <Welcome
              title={saved.length === 1 ? 'You saved 1 person for later' : `You saved ${saved.length} people for later`}
              body="You've seen everyone else. Have another look when you're ready."
              action="Review Them"
              onPress={review}
              secondary={lastNotNow && canUndo ? { label: 'Undo Last Not Now', onPress: () => void undo() } : undefined}
            />
          ) : (
            <Welcome
              title={selected ? `You've seen everyone in ${selected.circleName}` : "You're all caught up"}
              body={discover.open ? 'New people show up as more singles join.' : 'New people appear as friends join the circle.'}
              action={selected && passes.some((p) => p.left > 0) ? 'See Other Circles' : canUndo ? 'People You Skipped' : 'Refresh'}
              onPress={() => (selected && passes.some((p) => p.left > 0) ? void choose(null) : canUndo ? skipped() : void reload())}
              secondary={lastNotNow && canUndo ? { label: 'Undo Last Not Now', onPress: () => void undo() } : canUndo ? { label: 'Refresh', onPress: () => void reload() } : undefined}
            />
          )}
        </>
      )}

      <BestFitSheet
        guide={guide}
        faces={discover.cards.filter((x) => !best || x.circleId === best.circle.id).slice(0, 5)}
        key={best ? `${best.circle.id}:${best.ask}` : 'none'}
        circle={best?.circle ?? null}
        ask={best?.ask ?? false}
        onClose={() => setBest(null)}
        canLike
        onView={(fit) => {
          setBest(null);
          // Closed without answering: they wait on top of the deck.
          setData((d) => d && { ...d, discover: { ...d.discover, cards: [fit.card, ...d.discover.cards.filter((x) => x.userId !== fit.card.userId)] } });
        }}
        onDecide={(fit, liked) => {
          setBest(null);
          void decide(fit.card, liked ? 'right' : 'left');
        }}
      />
      <MatchSheet match={match} myPhotoVersion={me.photos[0]?.updatedAt ?? null} onClose={() => setMatch(null)} />
      <PlusSheet feature={plusSheet} visible={!!plusSheet} onClose={() => setPlusSheet(null)} />
    </View>
  );
}



/**
 * "New to the circle" (ADR 0032): someone who joined in the last few days, shown first.
 */
function NewcomerRibbon({ welcomedBy }: { welcomedBy: string }) {
  return (
    <Animated.View entering={FadeIn.delay(150).duration(400)} pointerEvents="none" style={{ position: 'absolute', top: space.xl + 40, left: space.lg, alignItems: 'flex-start', gap: 6 }}>
      <View style={{ borderRadius: 8, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 28, backgroundColor: '#F2454B' }}>
          <Icon name="sparkles" size={12} color="#FFFFFF" />
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF', letterSpacing: 1.2 }}>
            NEW TO THE CIRCLE
          </Text>
        </View>
      </View>
      <Glass onPhoto style={{ borderRadius: radius.capsule, paddingHorizontal: 10, height: 24, justifyContent: 'center' }}>
        <Text variant="caption2" weight="700" style={{ color: '#FFFFFF' }}>
          Welcomed by {welcomedBy}
        </Text>
      </Glass>
    </Animated.View>
  );
}
const AMBER_DARK = '#E89B1C';
const rank = (front: string[], id: string) => (front.includes(id) ? front.length - front.indexOf(id) : 0);


/** A round action: white (or glass on photos), or solid for Interested. */
function RoundButton({
  icon,
  label,
  size,
  color,
  solid,
  glass,
  badge,
  caption,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  size: number;
  color: string;
  solid?: boolean;
  glass?: boolean;
  badge?: number;
  /** A short name under the button, so nobody has to guess what it does. */
  caption?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const [beat, setBeat] = useState(0);
  return (
    <Pressable
      onPress={() => {
        if (icon === 'heart') setBeat((b) => b + 1);
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({ alignItems: 'center', gap: 5, opacity: disabled ? 0.35 : 1, transform: [{ scale: pressed ? 0.9 : 1 }] })}
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: solid ? color : glass ? 'rgba(255,255,255,0.16)' : c.surface,
          borderWidth: glass ? StyleSheet.hairlineWidth : 0,
          borderColor: 'rgba(255,255,255,0.35)',
          shadowColor: solid ? color : '#000',
          shadowOpacity: solid ? 0.35 : glass ? 0 : 0.08,
          shadowRadius: solid ? 14 : 10,
          shadowOffset: { width: 0, height: 5 },
          elevation: glass ? 0 : 3,
        }}
      >
        <Liquid beat={beat}>
          <Icon name={icon} size={size * 0.4} color={solid ? '#FFFFFF' : color} />
        </Liquid>
      </View>
      {badge !== undefined ? (
        <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 2, borderColor: color }}>
          <Text variant="caption2" weight="800" style={{ color }}>
            {badge}
          </Text>
        </View>
      ) : null}
      {caption ? (
        <Text variant="caption1" weight="700" color="secondaryLabel" numberOfLines={1}>
          {caption}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** One circle you hold a pass for (or "All circles"). */
function CircleTab({ pass, title, subtitle, on, onPress }: { pass?: DiscoverPass; title: string; subtitle: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${title}, ${subtitle}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        height: 54,
        paddingLeft: 7,
        paddingRight: 16,
        maxWidth: 230,
        borderRadius: 27,
        borderCurve: 'continuous',
        backgroundColor: on ? c.ink : c.surface,
        borderWidth: on ? 0 : StyleSheet.hairlineWidth,
        borderColor: c.separator,
      }}
    >
      {pass ? (
        <CircleCover id={pass.circleId} cover={pass.cover} ringScale={0.3} style={{ width: 40, height: 40, borderRadius: 20 }} />
      ) : (
        <Icon name="people" size={23} color={on ? c.onInk : c.label} />
      )}
      <View style={{ flexShrink: 1 }}>
        <Text variant="subheadline" weight="700" numberOfLines={1} style={{ color: on ? c.onInk : c.label }}>
          {title}
        </Text>
        <Text variant="caption1" numberOfLines={1} style={{ color: on ? c.onInk : c.secondaryLabel, opacity: on ? 0.75 : 1 }}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

/** Empty state with a soft collage of model photos (never members). */
function Welcome({
  title,
  body,
  action,
  onPress,
  secondary,
}: {
  title: string;
  body: string;
  action: string;
  onPress: () => void;
  secondary?: { label: string; onPress: () => void };
}) {
  const tiles = [MODELS[0], MODELS[1], MODELS[2], MODELS[3], MODELS[4], MODELS[5]];
  return (
    <Animated.View entering={FadeIn} style={{ flex: 1, paddingHorizontal: space.lg }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center', marginTop: space.md }}>
        {tiles.map((t, i) => (
          <PersonPhoto
            key={i}
            local={t}
            style={{ width: '31%', aspectRatio: 0.78, borderRadius: radius.lg, transform: [{ translateY: i % 3 === 1 ? 18 : 0 }] }}
          />
        ))}
      </View>
      <View style={{ marginTop: space.xxxl + space.md, gap: space.sm, paddingHorizontal: space.md }}>
        <Text variant="title1" weight="800" align="center">
          {title}
        </Text>
        <Text variant="body" color="secondaryLabel" align="center">
          {body}
        </Text>
      </View>
      <View style={{ marginTop: space.xl, gap: space.sm, paddingHorizontal: space.xl }}>
        <Button title={action} onPress={onPress} />
        {secondary ? <Button kind="plain" title={secondary.label} onPress={secondary.onPress} /> : null}
      </View>
    </Animated.View>
  );
}

/**
 * Discover before you can see anyone: three clear ways in. Being open first, because it needs
 * nobody else (ADR 0034); then circles; then friends.
 */
function GetStarted({ state, pool, canBeOpen, onOpened, onRefresh, refreshing }: { state: ParticipantView['state']; pool: ParticipantView['pool']; canBeOpen: boolean; onOpened: () => void; onRefresh: () => void; refreshing: boolean }) {
  const c = useColors();
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false));
  }, [t]);
  const [busy, setBusy] = useState(false);
  // A recommendation waiting for your yes is the quickest way in (ADR 0064).
  const [waiting, setWaiting] = useState<ReceivedRecommendation[]>([]);
  useEffect(() => {
    void api<ReceivedRecommendation[]>('/recommendations/me').then((r) => setWaiting(r.filter((x) => x.status === 'PENDING')), () => setWaiting([]));
  }, []);
  const blocked = pool.status === 'OPTED_IN' && !pool.considered;
  // "Be open" is earned: a circle you're in, or a friend's recommendation, comes first.
  const locked = !canBeOpen && pool.status === 'OPTED_OUT';
  const line = locked ? 'Get vouched by a recommender you know' : pool.status === 'PAUSED' ? 'On a break' : blocked ? (pool.blockers[0] ?? 'Almost there') : 'See singles who fit';
  async function open() {
    setBusy(true);
    try {
      await api('/matching/preferences', { method: 'POST', body: { action: pool.status === 'PAUSED' ? 'RESUME' : 'OPT_IN' } });
      haptic.success();
      onOpened();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const ask = () =>
    pool.status === 'PAUSED'
      ? void open()
      : confirmBeOpen(() => void open());
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 140, gap: space.md }} showsVerticalScrollIndicator={false}>
      {/* Fanned photos on a warm glow (model photos, never members). */}
      <Animated.View entering={FadeIn.duration(500)} style={{ height: 220, alignItems: 'center', justifyContent: 'center' }}>
        <Glow size={360} style={{ position: 'absolute' }} />
        <FanCard source={MODELS[0]} x={-78} y={16} rotate={-12} t={t} phase={0.5} />
        <FanCard source={MODELS[2]} x={78} y={16} rotate={12} t={t} phase={0.25} />
        <FanCard source={MODELS[1]} x={0} y={-4} rotate={0} t={t} phase={0} big />
        <FloatBadge icon="check" color="#30C46C" t={t} phase={0.1} style={{ left: 40, top: 34 }} />
        <FloatBadge icon="heart" color="#F2454B" t={t} phase={0.6} style={{ right: 38, top: 20 }} />
        <Glass style={{ position: 'absolute', bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17 }}>
          <Icon name="lock" size={12} color={c.tint} />
          <Text variant="footnote" weight="800">
            Private by default
          </Text>
        </Glass>
      </Animated.View>
      {waiting.length ? (
        <Pressable
          onPress={() => router.push('/vouch')}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
        >
          <Icon name="quote" size={20} color={c.tint} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline">{waiting.length === 1 ? `${waiting[0]!.recommenderName ?? 'A friend'} recommended you` : `${waiting.length} recommendations for you`}</Text>
            <Text variant="footnote" color="secondaryLabel">
              Accept to unlock Be open
            </Text>
          </View>
          <Icon name="chevron" size={13} color={c.tertiaryLabel} />
        </Pressable>
      ) : null}
      <View style={{ gap: 4, alignItems: 'center', marginBottom: space.sm }}>
        <Text weight="800" align="center" style={{ fontSize: 30, lineHeight: 35, letterSpacing: -0.7 }}>
          Start here
        </Text>
        <Text variant="body" color="secondaryLabel" align="center">
          New to MyAlárinà? These are the ways in.
        </Text>
      </View>

      {/* Real circles to visit or ask to join, nearest first: something to do on day one. */}
      <NearYouCircles state={state} />

      {/* Introductions: the one that needs nobody else. */}
      <Pressable
        onPress={() => {
          haptic.tap();
          // ADR 0064: how to get vouched, and any recommendation waiting for a yes.
          if (locked) return router.push('/vouch');
          if (!blocked) ask();
        }}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Be open. ${line}`}
        style={({ pressed }) => ({ borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }], shadowColor: '#F2454B', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 })}
      >
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tint }]} />
        <View pointerEvents="none" style={{ position: 'absolute', right: -50, bottom: -70, width: 200, height: 200, borderRadius: 100, borderWidth: 26, borderColor: 'rgba(255,255,255,0.12)' }} />
        <View style={{ padding: space.lg, gap: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.22)' }}>
              <Icon name={locked ? 'lockLine' : 'sparkles'} size={11} color="#FFFFFF" />
              <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
                {locked ? 'Needs a vouch' : 'Singles who fit you'}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text weight="800" style={{ color: '#FFFFFF', fontSize: 24, lineHeight: 28, letterSpacing: -0.4 }}>
                Be open
              </Text>
              <Text variant="subheadline" weight="600" style={{ color: 'rgba(255,255,255,0.92)' }}>
                {line}
              </Text>
            </View>
            <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
              {busy ? <ActivityIndicator color="#F2454B" /> : <Icon name={locked ? 'lockLine' : blocked ? 'clock' : 'arrowRight'} size={17} color="#F2454B" />}
            </View>
          </View>
        </View>
      </Pressable>

      <View style={{ flexDirection: 'row', gap: space.md }}>
        <WayTile icon="people" colors={['#F2454B', '#F2454B']} title="Find a circle" body="Ask to join or get a browse pass" onPress={() => router.navigate('/circles')} />
        <WayTile icon="personAdd" colors={['#F2454B', '#F2454B']} title="Add a friend" body="They can bring you in" onPress={() => router.push('/friends/add')} />
      </View>

      {refreshing ? null : (
        <Pressable onPress={onRefresh} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm, opacity: pressed ? 0.6 : 1 })}>
          <Icon name="undo" size={12} color={c.secondaryLabel} />
          <Text variant="subheadline" weight="700" color="secondaryLabel">
            Refresh
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

/** Shown until you add a photo: everyone on MyAlárinà has one (ADR 0034). */
function PhotoGate() {
  const c = useColors();
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false));
  }, [t]);
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: 1 + Math.sin(t.get() * Math.PI * 2) * 0.03 }] }));
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, paddingBottom: 140, gap: space.lg }} showsVerticalScrollIndicator={false}>
      <View style={{ width: 300, height: 250, alignItems: 'center', justifyContent: 'center' }}>
        <Glow size={340} style={{ position: 'absolute' }} />
        <FanCard source={MODELS[3]} x={-86} y={18} rotate={-12} t={t} phase={0.5} />
        <FanCard source={MODELS[5]} x={86} y={18} rotate={12} t={t} phase={0.25} />
        <Animated.View style={[{ width: 132, height: 172, borderRadius: 30, borderCurve: 'continuous', borderWidth: 3, borderStyle: 'dashed', borderColor: c.tint, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', gap: 6 }, pulse]}>
          <View style={{ width: 56, height: 56, borderRadius: 28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tint }]} />
            <Icon name="camera" size={22} color="#FFFFFF" />
          </View>
          <Text variant="subheadline" weight="800" style={{ color: c.tint }}>
            You
          </Text>
        </Animated.View>
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text weight="800" align="center" style={{ fontSize: 30, lineHeight: 35, letterSpacing: -0.7 }}>
          Add your photo
        </Text>
        <Text variant="body" color="secondaryLabel" align="center">
          Everyone here has one.
        </Text>
      </View>
      <Pressable
        onPress={() => {
          haptic.tap();
          router.push('/photos');
        }}
        accessibilityRole="button"
        accessibilityLabel="Add your photo"
        style={({ pressed }) => ({ alignSelf: 'stretch', height: 56, borderRadius: 28, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
      >
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.tint }}>
          <Icon name="camera" size={17} color="#FFFFFF" />
          <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
            Add Photo
          </Text>
        </View>
      </Pressable>
    </ScrollView>
  );
}

function FanCard({ source, x, y, rotate, t, phase, big }: { source: number; x: number; y: number; rotate: number; t: SharedValue<number>; phase: number; big?: boolean }) {
  const c = useColors();
  const bob = useAnimatedStyle(() => ({ transform: [{ translateX: x }, { translateY: y + Math.sin((t.get() + phase) * Math.PI * 2) * 4 }, { rotate: `${rotate}deg` }] }));
  return (
    <Animated.View style={[{ position: 'absolute', width: big ? 120 : 102, height: big ? 158 : 134, borderRadius: 28, borderCurve: 'continuous', borderWidth: 3, borderColor: c.background, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 6 }, bob]}>
      <PersonPhoto local={source} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

function FloatBadge({ icon, color, t, phase, style }: { icon: IconName; color: string; t: SharedValue<number>; phase: number; style: object }) {
  const c = useColors();
  const bob = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin((t.get() + phase) * Math.PI * 2) * 5 }] }));
  return (
    <Animated.View style={[{ position: 'absolute', zIndex: 3, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: color, borderWidth: 3, borderColor: c.background }, style, bob]}>
      <Icon name={icon} size={13} color="#FFFFFF" />
    </Animated.View>
  );
}

function WayTile({ icon, colors, title, body, onPress }: { icon: IconName; colors: readonly [string, string]; title: string; body: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => ({ flex: 1, padding: space.md, gap: space.lg, borderRadius: 26, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Icon name={icon} size={25} color={c.label} />
        <Icon name="arrowRight" size={14} color={c.secondaryLabel} />
      </View>
      <View style={{ gap: 2 }}>
        <Text variant="headline" weight="800">
          {title}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {body}
        </Text>
      </View>
    </Pressable>
  );
}
