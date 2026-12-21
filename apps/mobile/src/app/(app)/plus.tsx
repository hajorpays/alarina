import { router, Stack, useFocusEffect } from 'expo-router';
import { ID_CHECK , WEB_URL } from '@/lib/config';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { PLUS_PLAN_LABELS, PLUS_PLANS, type PlusCheckoutResponse, type PlusPlan, type PlusStatus } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { refreshPlus, usePlus } from '@/lib/plus';
import { storeBuy, storeConfigured, storePlans, storeRestore, type StorePlan } from '@/lib/purchases';
import { useScreen } from '@/lib/screen';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { ContinueButton } from '@/ui/onboard';
import { Banner, haptic, Loading, Text } from '@/ui/primitives';
import { Glass } from '@/ui/kit';
import { Display, Em, PHOTOS, type PhotoName } from '@/ui/vibe';

const PLAN_DAYS: Record<PlusPlan, number> = { weekly: 7, monthly: 30, quarterly: 90 };
const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const PENDING_KEY = 'alarina.plus.pendingRef';
const isWeb = Platform.OS === 'web';

/** One plan on screen: from our prices on the web, from the store in the app. */
interface PlanOption {
  plan: PlusPlan;
  price: string | null;
  perWeek: string | null;
  best: boolean;
  store?: StorePlan;
}

function webOptions(s: PlusStatus): PlanOption[] {
  const perDay = s.prices.map((p) => p.amount / PLAN_DAYS[p.plan]);
  const cheapest = Math.min(...perDay);
  return s.prices.map((p, i) => ({
    plan: p.plan,
    price: naira(p.amount),
    perWeek: p.plan === 'weekly' ? null : `${naira((p.amount / PLAN_DAYS[p.plan]) * 7)} a week`,
    best: s.prices.length > 1 && perDay[i] === cheapest,
  }));
}

/**
 * MyAlárinà Plus (ADR 0065): the paywall, and the "You have Plus" page. The server alone decides
 * who has Plus. Web pays with Paystack (a one-off period, nothing renews); the phone app uses the
 * App Store or Google Play through RevenueCat. Without a store key the app never dead-ends: it
 * shows what Plus is and that it's coming, and never points to cheaper prices elsewhere.
 */
export default function PlusScreen() {
  const plus = usePlus();
  const { me } = useSession();
  const [welcome, setWelcome] = useState(false);
  const [error, setError] = useState<string>();

  useFocusEffect(
    useCallback(() => {
      void refreshPlus().catch(() => undefined);
    }, []),
  );

  // Back from Paystack: Paystack adds ?reference=… (and trxref); we also remembered it.
  const checked = useRef(false);
  useEffect(() => {
    if (!isWeb || checked.current) return;
    checked.current = true;
    const q = new URLSearchParams(window.location.search);
    const fromUrl = q.get('reference') ?? q.get('trxref') ?? q.get('ref');
    if (fromUrl) window.history.replaceState(null, '', window.location.pathname);
    void (async () => {
      const ref = fromUrl ?? (await prefs.get(PENDING_KEY).catch(() => null));
      if (!ref) return;
      try {
        const s = await api<PlusStatus>('/plus/verify', { method: 'POST', body: { reference: ref } });
        await prefs.remove(PENDING_KEY).catch(() => undefined);
        await refreshPlus().catch(() => undefined);
        if (s.plus) {
          haptic.success();
          setWelcome(true);
        }
      } catch (e) {
        // Only worth saying when they've just come back; a stale remembered reference stays quiet.
        if (fromUrl) setError(errorMessage(e));
        else await prefs.remove(PENDING_KEY).catch(() => undefined);
      }
    })();
  }, []);

  if (!plus) return <Loading kind="form" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {plus.plus ? <HavePlus plus={plus} welcome={welcome} /> : <Paywall plus={plus} userId={me?.id} onBought={() => setWelcome(true)} />}
      {error ? <Banner message={error} /> : null}
    </>
  );
}

/* ───────────────────────── Not Plus yet: the offer ───────────────────────── */

function Paywall({ plus, userId, onBought }: { plus: PlusStatus; userId: string | undefined; onBought: () => void }) {
  const native = !isWeb;
  const [storeList, setStoreList] = useState<StorePlan[] | null | undefined>(native && storeConfigured() ? undefined : null);
  const [chosen, setChosen] = useState<PlusPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!native || !userId || !storeConfigured()) return;
    let live = true;
    void storePlans(userId)
      .then((l) => live && setStoreList(l && l.length ? l : null))
      .catch(() => live && setStoreList(null));
    return () => {
      live = false;
    };
  }, [native, userId]);

  const options: PlanOption[] = useMemo(() => {
    if (!native) return webOptions(plus);
    if (storeList) return storeList.map((s) => ({ plan: s.plan, price: s.price, perWeek: null, best: s.plan === 'quarterly' && storeList.length > 1, store: s }));
    // No store yet: the plans, without prices.
    return PLUS_PLANS.map((p) => ({ plan: p, price: null, perWeek: null, best: false }));
  }, [native, plus, storeList]);

  const selected = chosen ?? options.find((o) => o.best)?.plan ?? options[0]?.plan ?? null;
  const canBuy = plus.paywall && (native ? !!storeList : options.length > 0);
  const soon = !plus.paywall || (native && storeList === null);

  async function buy() {
    if (busy || !selected) return;
    setBusy(true);
    setError(undefined);
    try {
      if (native) {
        const opt = options.find((o) => o.plan === selected);
        if (!opt?.store || !userId) return;
        if ((await storeBuy(userId, opt.store)) === 'cancelled') return;
        // The store tells our server (RevenueCat webhook); give it a moment to arrive.
        for (let i = 0; i < 6; i++) {
          const s = await refreshPlus();
          if (s.plus) break;
          await new Promise((r) => setTimeout(r, 1500));
        }
        haptic.success();
        onBought();
        return;
      }
      const res = await api<PlusCheckoutResponse>('/plus/checkout', { method: 'POST', body: { plan: selected } });
      if (res.url) {
        await prefs.set(PENDING_KEY, res.reference).catch(() => undefined);
        window.location.assign(res.url);
        return;
      }
      // Development mock: Plus is granted at once.
      await refreshPlus();
      haptic.success();
      onBought();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!userId || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await storeRestore(userId);
      const s = await refreshPlus();
      if (s.plus) onBought();
      else setError('We’ll add Plus as soon as the store confirms it. Check back in a minute.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const cta = isWeb && selected ? `Get Plus · ${options.find((o) => o.plan === selected)?.price ?? ''}` : 'Continue';
  const footer = soon ? (
    <View style={{ gap: space.sm, alignItems: 'center' }}>
      <Text variant="body" weight="700" align="center" style={{ color: INK, fontFamily: rounded }}>
        {plus.paywall ? 'Plus is coming to the app soon.' : 'Plus opens soon. Everything you use today stays free.'}
      </Text>
      <Pressable onPress={goBack} accessibilityRole="button" hitSlop={8}>
        <Text variant="subheadline" weight="700" color="tint">
          Keep exploring
        </Text>
      </Pressable>
    </View>
  ) : (
    <View style={{ gap: space.sm }}>
      <ContinueButton title={cta} busy={busy} disabled={!selected} onPress={() => void buy()} />
      <Text variant="caption1" align="center" style={{ color: MUTED }}>
        {native ? 'Renews until you cancel in your store settings.' : 'One payment. Nothing renews, no card kept on file.'}
      </Text>
    </View>
  );

  return (
    <DarkPage
      photo="coupleRedDress"
      kicker={plus.trialAvailable ? 'Your first week is free' : null}
      title={
        <>
          Meet the people who already <Em>like you</Em>.
        </>
      }
      line="Plus shows you everyone, every morning’s best fit, and more ways to be seen your way."
      footer={footer}
      right={native && storeList ? { label: 'Restore', onPress: () => void restore() } : undefined}
    >
      <FeatureRail />
      <SectionTitle>Choose your plan</SectionTitle>
      <View style={{ flexDirection: 'row', gap: space.sm, marginHorizontal: space.xl, marginTop: space.md }} accessibilityRole="radiogroup">
        {options.map((o) => (
          <PlanTile key={o.plan} option={o} on={selected === o.plan} disabled={!canBuy} onPress={() => setChosen(o.plan)} />
        ))}
      </View>
      <View style={{ marginHorizontal: space.xl, marginTop: space.xl, gap: space.md }}>
        {error ? <Banner message={error} inline /> : null}
        <AlsoIncluded />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.md }}>
          <Icon name="lockLine" size={13} color={MUTED} />
          <Text variant="footnote" style={{ color: MUTED }}>
            Shows as “MyAlárinà Plus” on your statement
          </Text>
        </View>
        <LegalLinks />
      </View>
    </DarkPage>
  );
}

const UNIT: Record<PlusPlan, [string, string]> = { weekly: ['1', 'week'], monthly: ['1', 'month'], quarterly: ['3', 'months'] };

function PlanTile({ option, on, disabled, onPress }: { option: PlanOption; on: boolean; disabled: boolean; onPress: () => void }) {
  const c = useColors();
  const [n, unit] = UNIT[option.plan];
  const lit = on && !disabled;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={`${PLUS_PLAN_LABELS[option.plan]}${option.price ? `, ${option.price}` : ''}${option.best ? ', best value' : ''}`}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        paddingTop: space.xl,
        paddingBottom: space.lg,
        paddingHorizontal: space.xs,
        borderRadius: 24,
        borderCurve: 'continuous',
        backgroundColor: lit ? CARD_ON : CARD,
        borderWidth: 2,
        borderColor: lit ? c.tint : LINE,
        opacity: disabled ? 0.55 : 1,
        transform: [{ scale: pressed ? 0.97 : lit ? 1.03 : 1 }],
      })}
    >
      {option.best ? (
        <View style={{ position: 'absolute', top: -12, paddingHorizontal: 10, height: 24, justifyContent: 'center', borderRadius: 12, backgroundColor: c.tint }}>
          <Text variant="caption2" weight="800" style={{ color: '#FFFFFF', letterSpacing: 0.8, textTransform: 'uppercase' }}>
            Best value
          </Text>
        </View>
      ) : null}
      <Text style={{ color: INK, fontSize: 40, lineHeight: 44, fontWeight: '800', fontFamily: rounded, letterSpacing: -1 }}>{n}</Text>
      <Text variant="subheadline" weight="700" style={{ color: lit ? INK : MUTED }}>
        {unit}
      </Text>
      <View style={{ width: 28, height: 2, borderRadius: 1, backgroundColor: lit ? c.tint : LINE, marginVertical: space.md }} />
      <Text variant="headline" weight="800" style={{ color: INK, fontFamily: rounded }}>
        {option.price ?? 'Soon'}
      </Text>
      <Text variant="caption2" style={{ color: MUTED, marginTop: 2 }}>
        {option.perWeek ?? (option.plan === 'weekly' && option.price ? 'try it out' : ' ')}
      </Text>
    </Pressable>
  );
}

/* ───────────────────────── Already Plus ───────────────────────── */

function HavePlus({ plus, welcome }: { plus: PlusStatus; welcome: boolean }) {
  const store = plus.source === 'APP_STORE' || plus.source === 'PLAY_STORE';
  const line = plus.endsAt
    ? plus.renews
      ? `Renews ${longDate(plus.endsAt)}.`
      : `Yours until ${longDate(plus.endsAt)}.`
    : plus.source === 'EVERYONE'
      ? 'On for everyone while we test.'
      : 'Everything below is yours.';
  const kicker = plus.source === 'TRIAL' ? 'Your free week' : plus.source === 'FOUNDING' ? 'Founding member' : plus.source === 'REFERRAL' ? 'For bringing friends' : null;
  const note = store
    ? `Cancel any time in ${plus.source === 'APP_STORE' ? 'your App Store' : 'Google Play'} subscriptions.`
    : plus.source === 'PAYSTACK' || plus.source === 'MOCK'
      ? 'Nothing renews by itself. We’ll remind you before it ends.'
      : null;
  return (
    <DarkPage
      photo="coupleHug"
      kicker={kicker}
      title={
        welcome ? (
          <>
            Welcome to <Em>Plus</Em>!
          </>
        ) : (
          <>
            You have <Em>Plus</Em>.
          </>
        )
      }
      line={line}
      footer={
        <View style={{ gap: space.sm }}>
          <ContinueButton title="See who likes you" onPress={() => router.push('/chats/likes')} />
          {note ? (
            <Text variant="caption1" align="center" style={{ color: MUTED }}>
              {note}
            </Text>
          ) : null}
        </View>
      }
    >
      <FeatureRail />
      <View style={{ marginHorizontal: space.xl, marginTop: space.xl, gap: space.md }}>
        <AlsoIncluded />
        <Pressable onPress={() => router.push('/plus-settings')} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, backgroundColor: CARD, borderWidth: 1, borderColor: LINE, opacity: pressed ? 0.8 : 1 })}>
          <Icon name="slidersLine" size={20} color={INK} />
          <Text variant="body" weight="700" style={{ color: INK, flex: 1 }}>
            Private Mode, filters and travel
          </Text>
          <Icon name="chevron" size={14} color={MUTED} />
        </Pressable>
        <LegalLinks />
      </View>
    </DarkPage>
  );
}

/* ───────────────────────── Shared bits ───────────────────────── */

/** Plus pages are always dark: it reads as the premium room, in light or dark mode. */
const BG = '#09090B';
const CARD = '#16161A';
const CARD_ON = '#1F1416';
const LINE = 'rgba(255,255,255,0.10)';
const INK = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.60)';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/discover');
}

function DarkPage({
  photo,
  kicker,
  title,
  line,
  footer,
  right,
  children,
}: {
  photo: PhotoName;
  kicker: string | null;
  title: ReactNode;
  line: string;
  footer: ReactNode;
  right?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { height } = useScreen();
  const hero = Math.min(560, height * 0.62);
  const [footerH, setFooterH] = useState(150);
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ paddingBottom: footerH + space.xl }} showsVerticalScrollIndicator={false}>
        <View style={{ height: hero }}>
          <Image source={PHOTOS[photo]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} transition={250} />
          <LinearGradient colors={['rgba(9,9,11,0.55)', 'rgba(9,9,11,0)', 'rgba(9,9,11,0.35)', BG]} locations={[0, 0.25, 0.62, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ position: 'absolute', bottom: 0, left: space.xl, right: space.xl, gap: space.md }}>
            <Animated.View entering={reduce ? undefined : FadeInDown.duration(450)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text variant="subheadline" weight="800" style={{ color: INK, fontFamily: rounded, letterSpacing: -0.2 }}>
                MyAlárinà
              </Text>
              <View style={{ paddingHorizontal: 9, height: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: c.tint }}>
                <Text variant="caption2" weight="900" style={{ color: '#FFFFFF', letterSpacing: 1.4 }}>
                  PLUS
                </Text>
              </View>
              {kicker ? (
                <Text variant="footnote" weight="700" style={{ color: MUTED }}>
                  {`· ${kicker}`}
                </Text>
              ) : null}
            </Animated.View>
            <Animated.View entering={reduce ? undefined : FadeInDown.delay(80).duration(450)}>
              <Display variant="hero" style={{ color: INK }}>
                {title}
              </Display>
            </Animated.View>
            <Animated.View entering={reduce ? undefined : FadeInDown.delay(160).duration(450)}>
              <Text variant="body" style={{ color: MUTED }}>
                {line}
              </Text>
            </Animated.View>
          </View>
        </View>
        <Animated.View entering={reduce ? undefined : FadeInDown.delay(240).duration(450)}>{children}</Animated.View>
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            goBack();
          }}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={6}
        >
          <Glass onPhoto style={{ width: 40, height: 40, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={15} color="#FFFFFF" weight="bold" />
          </Glass>
        </Pressable>
        {right ? (
          <Pressable onPress={right.onPress} accessibilityRole="button" hitSlop={8}>
            <Text variant="subheadline" weight="700" style={{ color: INK }}>
              {right.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View
        onLayout={(e) => setFooterH(e.nativeEvent.layout.height)}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: insets.bottom + space.lg, backgroundColor: BG, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE }}
      >
        {footer}
      </View>
    </View>
  );
}

/** The big reasons, each on its own photo: swipe through them. */
const FEATURES: { icon: IconName; title: string; line: string; photo: PhotoName }[] = [
  { icon: 'heartLine', title: 'See who likes you', line: 'Everyone, with photos. Answer in any order.', photo: 'womanSmile' },
  { icon: 'sparklesLine', title: 'Today’s Best Fit', line: 'One person each morning, with the reasons.', photo: 'coupleStudio' },
  { icon: 'privateEye', title: 'Private Mode', line: 'Seen only by your circles and people you like.', photo: 'womanLocs' },
  { icon: 'shieldLine', title: 'Trust filters', line: ID_CHECK ? 'Only verified IDs, or people others vouch for.' : 'Only people others vouch for.', photo: 'friendsGreen' },
  { icon: 'pinLine', title: 'Travel Mode', line: 'Meet singles in another city before you land.', photo: 'coupleDenim' },
];

const MORE: { icon: IconName; text: string }[] = [
  { icon: 'heartLine', text: 'Interested as often as you like' },
  { icon: 'undo', text: 'Take back a “Not now”' },
  { icon: 'ticketOutline', text: 'Three-day circle passes, asked first' },
  { icon: 'bolt', text: 'Your week in numbers, just for you' },
];

function FeatureRail() {
  const W = 236;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={W + space.md}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: space.xl, gap: space.md, paddingTop: space.xxl }}
    >
      {FEATURES.map((f) => (
        <View key={f.title} style={{ width: W, height: 300, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: CARD }} accessible accessibilityLabel={`${f.title}. ${f.line}`}>
          <Image source={PHOTOS[f.photo]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} transition={200} />
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.85)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 6 }}>
            <Icon name={f.icon} size={24} color="#FFFFFF" />
            <Text variant="title3" weight="800" style={{ color: '#FFFFFF', fontFamily: rounded, letterSpacing: -0.4 }}>
              {f.title}
            </Text>
            <Text variant="footnote" style={{ color: 'rgba(255,255,255,0.82)' }}>
              {f.line}
            </Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="title2" weight="800" style={{ color: INK, fontFamily: rounded, letterSpacing: -0.5, marginHorizontal: space.xl, marginTop: space.xxxl, marginBottom: space.sm }}>
      {children}
    </Text>
  );
}

function AlsoIncluded() {
  const c = useColors();
  return (
    <View style={{ padding: space.lg, borderRadius: 24, borderCurve: 'continuous', backgroundColor: CARD, borderWidth: 1, borderColor: LINE, gap: space.md }}>
      <Text variant="footnote" weight="800" style={{ color: MUTED, letterSpacing: 1.2, textTransform: 'uppercase' }}>
        Also with Plus
      </Text>
      {MORE.map((m) => (
        <View key={m.text} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Icon name={m.icon} size={19} color={c.tint} />
          <Text variant="body" weight="600" style={{ color: INK, flex: 1 }}>
            {m.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

function LegalLinks() {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.sm }}>
      <SmallLink label="Terms" onPress={() => openLegal('terms')} />
      <Text variant="footnote" style={{ color: MUTED }}>
        ·
      </Text>
      <SmallLink label="Privacy" onPress={() => openLegal('privacy')} />
    </View>
  );
}

function SmallLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      <Text variant="footnote" weight="600" style={{ color: MUTED }}>
        {label}
      </Text>
    </Pressable>
  );
}

function openLegal(page: 'terms' | 'privacy') {
  void WebBrowser.openBrowserAsync(`${WEB_URL}/legal/${page}.html`);
}
