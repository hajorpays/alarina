import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CIRCLE_COVER_KEYS, CIRCLE_COVERS, VISIBILITY_LABELS, type CircleCoverKey, type CircleVisibility, type FriendView, type MyCircleView, type VouchConfirm } from '@alarina/shared';
import { COVER_IMAGES } from '@/features/circle-ui';
import { FriendAvatar } from '@/features/friend-ui';
import { VouchSheet } from '@/features/vouch-confirms';
import { Pick } from '@/features/vouch-ui';
import { api, errorMessage } from '@/lib/api';
import { useScreen } from '@/lib/screen';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { DUR, EASE_IN, EASE_MORPH, rowIn } from '@/ui/motion';
import { ContinueButton } from '@/ui/onboard';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { matches, NoResults, SearchExpand } from '@/ui/search-field';

/** The fewest friends you pick to start a circle (ADR 0036; the server checks too). */
const MIN_FRIENDS = 2;
const STEPS = ['Friends', 'Name', 'Who sees it'] as const;
const NAME_IDEAS = ['Church friends', 'Work friends', 'Uni friends', 'Sunday table'] as const;
const WHO: { key: CircleVisibility; icon: IconName; hint: string }[] = [
  { key: 'FRIENDS', icon: 'people', hint: 'Your friends can find it and ask to join' },
  { key: 'PUBLIC', icon: 'globe', hint: 'Anyone can find it and ask to join' },
  { key: 'PRIVATE', icon: 'lock', hint: 'Only the people in it know about it' },
];

const listNames = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.length === 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;

/**
 * Start a circle in three short steps: who's in it, its name, who can find it. The circle itself
 * sits at the top the whole way: you in the middle, a seat for each friend, filling as you pick.
 * Picking someone is vouching for them (ADR 0084), and each friend still says yes first.
 */
export function CreateCircle({
  held,
  fresh,
  onDone,
}: {
  /** Applied, not yet approved: invites wait until the team says yes. */
  held: boolean;
  /** Another circle beside the ones you run (ADR 0033): it needs its own name. */
  fresh: boolean;
  onDone: (circle: MyCircleView, then: 'circle' | 'bring') => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { me } = useSession();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [said, setSaid] = useState<Record<string, VouchConfirm[]>>({});
  const [vouching, setVouching] = useState<FriendView | null>(null);
  const [name, setName] = useState('');
  const [typing, setTyping] = useState(false);
  const [cover, setCover] = useState<CircleCoverKey>(CIRCLE_COVER_KEYS[0]!);
  const [visibility, setVisibility] = useState<CircleVisibility>('FRIENDS');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [made, setMade] = useState<MyCircleView>();
  const { data: friends, error, reload } = useLoad(() => api<FriendView[]>('/circles/friends'));

  const trimmed = name.trim();
  const first = me?.preferredName?.split(' ')[0];
  const shownName = trimmed || (fresh ? 'Your new circle' : first ? `${first}’s Singles Circle` : 'Your circle');
  const nameOk = fresh ? trimmed.length >= 2 : trimmed.length !== 1;
  const inside = picked.map((id) => friends?.find((f) => f.userId === id)).filter((f): f is FriendView => !!f);
  const short = MIN_FRIENDS - picked.length;
  const needsFriends = !!friends && friends.length < MIN_FRIENDS;

  const back = () => {
    haptic.tap();
    setFailed(undefined);
    if (step) setStep(step - 1);
    else if (router.canGoBack()) router.back();
    else router.replace('/circles');
  };

  async function create() {
    if (busy) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const view = await api<MyCircleView>(fresh ? '/circles' : '/circles/mine', {
        method: fresh ? 'POST' : 'PUT',
        body: { name: trimmed || null, bio: null, visibility, cover, state: 'LAGOS', members: picked.map((userId) => ({ userId, vouch: 'KNOWN_PERSONALLY', confirms: said[userId] })) },
      });
      haptic.success();
      setMade(view);
    } catch (e) {
      setFailed(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  const stage = (size: 'full' | 'small' | 'done') => (
    <Stage cover={cover} friends={inside} name={step || made ? shownName : undefined} size={size} top={insets.top}>
      {made ? null : <Steps step={step} onBack={back} onStep={setStep} />}
    </Stage>
  );

  if (made) {
    const names = inside.map((f) => f.name.split(' ')[0]!);
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <Stack.Screen options={{ headerShown: false }} />
        {stage('done')}
        <Sheet>
          <Animated.View entering={reduce ? undefined : FadeInDown.delay(80).duration(DUR.slow)} style={{ flex: 1, paddingHorizontal: space.xl, paddingTop: space.xxl, gap: space.sm }}>
            <Title>{held ? 'Your circle is ready' : 'Invites sent'}</Title>
            <Text variant="body" color="secondaryLabel">
              {held ? `${listNames(names)} will hear from you the moment our team approves you.` : `${listNames(names)} can say yes in the app. Your circle opens once two friends are in.`}
            </Text>
          </Animated.View>
        </Sheet>
        <View style={{ paddingHorizontal: space.lg, paddingBottom: insets.bottom + space.md, gap: space.xs }}>
          <ContinueButton title="See my circle" onPress={() => onDone(made, 'circle')} />
          <Button title="Add more friends" kind="plain" onPress={() => onDone(made, 'bring')} />
        </View>
      </View>
    );
  }

  const shown = (friends ?? []).filter((f) => matches(f.name, q));
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false }} />
      <VouchSheet
        name={vouching?.name ?? null}
        onClose={() => setVouching(null)}
        onVouch={(confirms) => {
          const id = vouching!.userId;
          setSaid((s) => ({ ...s, [id]: confirms }));
          setPicked((p) => [...p.filter((x) => x !== id), id]);
          setVouching(null);
          haptic.success();
        }}
      />
      {stage(typing ? 'small' : 'full')}

      <Sheet>
        <ScrollView key={step} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: space.xl, paddingBottom: space.huge }}>
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)} style={{ gap: space.lg }}>
            {step === 0 ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: space.xl, gap: space.sm }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Title>{needsFriends ? 'Two friends start a circle' : 'Who’s in it?'}</Title>
                    <Text variant="callout" color="secondaryLabel">
                      {needsFriends ? 'Add them here first, then pick them.' : 'Single friends you’d vouch for. Each says yes first.'}
                    </Text>
                  </View>
                  {(friends?.length ?? 0) > 5 ? <SearchExpand value={q} onChange={setQ} placeholder="Search friends" /> : null}
                </View>
                {error && !friends ? (
                  <View style={{ gap: space.sm }}>
                    <Banner message={error} />
                    <Button title="Try Again" kind="plain" onPress={() => void reload()} />
                  </View>
                ) : null}
                {q.trim() && !shown.length ? <NoResults query={q} /> : null}
                <View>
                  {shown.map((f, i) => (
                    <FriendPick
                      key={f.userId}
                      f={f}
                      index={i}
                      on={picked.includes(f.userId)}
                      onPress={() => {
                        haptic.tap();
                        if (picked.includes(f.userId)) setPicked((p) => p.filter((x) => x !== f.userId));
                        else setVouching(f);
                      }}
                    />
                  ))}
                  {friends && !needsFriends ? <NewFriend /> : null}
                </View>
              </>
            ) : step === 1 ? (
              <>
                <View style={{ paddingHorizontal: space.xl }}>
                  <Title>Give it a name</Title>
                </View>
                <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    maxLength={60}
                    returnKeyType="done"
                    placeholder={fresh ? 'Circle name' : shownName}
                    placeholderTextColor={c.placeholder}
                    accessibilityLabel="Circle name"
                    style={{ height: 60, paddingHorizontal: space.lg, borderRadius: 20, backgroundColor: c.fill, color: c.label, fontSize: 20, fontWeight: '700', fontFamily: rounded }}
                  />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {NAME_IDEAS.map((n) => (
                      <Pick key={n} label={n} on={trimmed === n} onPress={() => setName(trimmed === n ? '' : n)} />
                    ))}
                  </View>
                </View>
                <View style={{ gap: space.md }}>
                  <Text variant="headline" weight="800" style={{ paddingHorizontal: space.xl, fontFamily: rounded }}>
                    Cover
                  </Text>
                  <Covers value={cover} onChange={setCover} />
                </View>
              </>
            ) : (
              <>
                <View style={{ paddingHorizontal: space.xl, gap: 4 }}>
                  <Title>Who can find it?</Title>
                  <Text variant="callout" color="secondaryLabel">
                    Nobody joins without your yes.
                  </Text>
                </View>
                <View style={{ paddingHorizontal: space.lg, gap: space.sm }} accessibilityRole="radiogroup">
                  {WHO.map((o) => (
                    <WhoRow key={o.key} icon={o.icon} label={VISIBILITY_LABELS[o.key]} hint={o.hint} on={visibility === o.key} onPress={() => setVisibility(o.key)} />
                  ))}
                </View>
              </>
            )}
          </Animated.View>
        </ScrollView>
      </Sheet>

      <View style={{ paddingHorizontal: space.lg, paddingBottom: (typing ? 0 : insets.bottom) + space.md, paddingTop: space.sm, gap: space.sm, backgroundColor: c.background }}>
        {failed ? <Banner message={failed} /> : null}
        {step === 0 ? (
          needsFriends ? (
            <ContinueButton title="Add a friend" onPress={() => router.push('/friends/add')} />
          ) : (
            <ContinueButton title={short > 0 ? `Pick ${short} ${picked.length ? 'more' : 'friends'}` : `Continue with ${picked.length}`} arrow={short <= 0} disabled={short > 0} onPress={() => setStep(1)} />
          )
        ) : step === 1 ? (
          <ContinueButton disabled={!nameOk} onPress={() => setStep(2)} />
        ) : (
          <ContinueButton title={held ? 'Save my circle' : `Start and invite ${picked.length}`} busy={busy} onPress={() => void create()} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/* ───────────────────────── The circle, at the top ───────────────────────── */

const SEAT = 58;
const MAX_SEATS = 8;

/** The cover with your circle on it. It gives way to the keyboard, and grows when it's done. */
function Stage({ cover, friends, name, size, top, children }: { cover: CircleCoverKey; friends: FriendView[]; name?: string; size: 'full' | 'small' | 'done'; top: number; children?: ReactNode }) {
  const { height } = useScreen();
  const reduce = useReducedMotion();
  const full = Math.min(370, Math.max(290, height * 0.43));
  const tall = Math.min(520, height * 0.58);
  const target = top + (size === 'done' ? tall : size === 'small' ? 148 : full);
  const ring = size === 'small' ? 0 : size === 'done' ? Math.min(1.2, (tall - 116) / 236) : name ? Math.min(0.78, (full - 142) / 236) : Math.min(1, (full - 110) / 236);
  const h = useSharedValue(target);
  const k = useSharedValue(ring);
  useEffect(() => {
    const t = { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH };
    h.set(withTiming(target, t));
    k.set(withTiming(ring, t));
  }, [target, ring, reduce, h, k]);
  const box = useAnimatedStyle(() => ({ height: h.get() }));
  const orbit = useAnimatedStyle(() => ({ height: 236 * k.get(), opacity: Math.min(1, k.get() * 2) }));
  const scaled = useAnimatedStyle(() => ({ transform: [{ scale: Math.max(0.01, k.get()) }] }));
  return (
    <Animated.View style={[{ overflow: 'hidden', backgroundColor: '#111114' }, box]}>
      <Image source={COVER_IMAGES[cover]} style={StyleSheet.absoluteFill} contentFit="cover" transition={DUR.base} accessibilityIgnoresInvertColors />
      <LinearGradient colors={['rgba(10,10,12,0.72)', 'rgba(10,10,12,0.45)', 'rgba(10,10,12,0.78)']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={{ paddingTop: top + space.sm }}>{children}</View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingBottom: 28 }}>
        <Animated.View style={[{ alignItems: 'center', justifyContent: 'center' }, orbit]}>
          <Animated.View style={scaled}>
            <Orbit friends={friends} />
          </Animated.View>
        </Animated.View>
        {name ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.base)} style={{ paddingHorizontal: space.xl }}>
            <Text weight="800" align="center" numberOfLines={1} adjustsFontSizeToFit style={{ color: '#FFFFFF', fontSize: size === 'done' ? 32 : 26, lineHeight: size === 'done' ? 38 : 32, letterSpacing: -0.6, fontFamily: rounded }}>
              {name}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** You in the middle, a seat for each friend on the ring. Two seats wait until they're taken. */
function Orbit({ friends }: { friends: FriendView[] }) {
  const more = friends.length - MAX_SEATS;
  const seated = friends.slice(0, MAX_SEATS);
  const n = Math.max(MIN_FRIENDS, seated.length);
  const r = 88;
  const at = (i: number) => {
    // Two sit either side of you; from three on, the first is at the top.
    const a = (n === 2 ? Math.PI : -Math.PI / 2) + (i * 2 * Math.PI) / n;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  };
  return (
    <View style={{ width: 236, height: 236, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={friends.length ? `In your circle: ${friends.map((f) => f.name).join(', ')}` : 'Two seats to fill'}>
      <View style={{ position: 'absolute', width: r * 2, height: r * 2, borderRadius: r, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.4)' }} />
      <PersonPhoto own style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 2.5, borderColor: '#FFFFFF' }} />
      {Array.from({ length: n }, (_, i) => {
        const f = seated[i];
        return <Seat key={f?.userId ?? `seat-${i}`} f={f} {...at(i)} />;
      })}
      {more > 0 ? (
        <View style={{ position: 'absolute', right: 0, bottom: 0, height: 28, paddingHorizontal: 10, borderRadius: 14, justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
          <Text variant="footnote" weight="800" style={{ color: '#111114' }}>{`+${more}`}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Seat({ f, x, y }: { f?: FriendView; x: number; y: number }) {
  const reduce = useReducedMotion();
  const px = useSharedValue(x);
  const py = useSharedValue(y);
  useEffect(() => {
    const t = { duration: reduce ? 0 : DUR.slow, easing: EASE_MORPH };
    px.set(withTiming(x, t));
    py.set(withTiming(y, t));
  }, [x, y, reduce, px, py]);
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: px.get() }, { translateY: py.get() }] }));
  return (
    <Animated.View style={[{ position: 'absolute' }, place]}>
      {f ? (
        <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.base).easing(EASE_IN)} style={{ borderRadius: SEAT / 2 + 2.5, borderWidth: 2.5, borderColor: '#FFFFFF', backgroundColor: '#FFFFFF' }}>
          <FriendAvatar f={f} size={SEAT} />
        </Animated.View>
      ) : (
        <View style={{ width: SEAT, height: SEAT, borderRadius: SEAT / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.85)', backgroundColor: 'rgba(20,20,24,0.72)' }} />
      )}
    </Animated.View>
  );
}

/** Where you are, by name. A finished step can be tapped to go back to it. */
function Steps({ step, onBack, onStep }: { step: number; onBack: () => void; onStep: (i: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg }}>
      <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel={step ? 'Back' : 'Close'} style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Icon name={step ? 'back' : 'close'} size={19} color="#FFFFFF" weight="bold" />
      </Pressable>
      {STEPS.map((label, i) => (
        <Pressable
          key={label}
          onPress={() => {
            haptic.tap();
            onStep(i);
          }}
          disabled={i >= step}
          accessibilityRole="button"
          accessibilityLabel={`Step ${i + 1} of ${STEPS.length}, ${label}${i < step ? ', done' : i === step ? ', now' : ''}`}
          style={{ flex: 1, height: 44, justifyContent: 'center', gap: 6 }}
        >
          <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? '#FFFFFF' : 'rgba(255,255,255,0.3)' }} />
          <Text variant="caption1" weight={i === step ? '800' : '600'} numberOfLines={1} style={{ color: i <= step ? '#FFFFFF' : 'rgba(255,255,255,0.7)' }}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ───────────────────────── Pieces ───────────────────────── */

function Sheet({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={{ flex: 1, marginTop: -28, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.background }}>{children}</View>;
}

function Title({ children }: { children: string }) {
  return (
    <Text weight="800" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.7, fontFamily: rounded }}>
      {children}
    </Text>
  );
}

function FriendPick({ f, index, on, onPress }: { f: FriendView; index: number; on: boolean; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={rowIn(index, reduce)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={f.name}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 9, paddingHorizontal: space.xl, backgroundColor: pressed ? c.fill : 'transparent' })}
      >
        <FriendAvatar f={f} size={52} />
        <Text variant="headline" weight="700" numberOfLines={1} style={{ flex: 1 }}>
          {f.name}
        </Text>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.tint : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: c.tertiaryLabel }}>
          {on ? <Icon name="check" size={14} color="#FFFFFF" weight="bold" /> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

function NewFriend() {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/friends/add');
      }}
      accessibilityRole="button"
      accessibilityLabel="Add a new friend"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 9, paddingHorizontal: space.xl, backgroundColor: pressed ? c.fill : 'transparent' })}
    >
      <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.tertiaryLabel, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="plus" size={18} color={c.label} />
      </View>
      <Text variant="headline" weight="700" style={{ flex: 1 }}>
        Add a new friend
      </Text>
      <Icon name="chevron" size={13} color={c.tertiaryLabel} />
    </Pressable>
  );
}

function Covers({ value, onChange }: { value: CircleCoverKey; onChange: (k: CircleCoverKey) => void }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
      {CIRCLE_COVER_KEYS.map((k) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            onPress={() => {
              haptic.tap();
              onChange(k);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Cover: ${CIRCLE_COVERS[k]}`}
            style={({ pressed }) => ({ padding: 3, borderRadius: 23, borderCurve: 'continuous', borderWidth: 2.5, borderColor: on ? c.tint : 'transparent', opacity: pressed ? 0.8 : 1 })}
          >
            <Image source={COVER_IMAGES[k]} style={{ width: 84, height: 84, borderRadius: 18 }} contentFit="cover" />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function WhoRow({ icon, label, hint, on, onPress }: { icon: IconName; label: string; hint: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${label}. ${hint}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', borderWidth: 2, borderColor: on ? c.tint : 'transparent', backgroundColor: pressed ? c.surfacePressed : c.surface })}
    >
      <Icon name={icon} size={22} color={on ? c.tint : c.secondaryLabel} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="800" style={{ fontFamily: rounded }}>
          {label}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {hint}
        </Text>
      </View>
    </Pressable>
  );
}
