import { OpenSwitch } from '@/features/open-switch';
import { useInvite } from '@/lib/invite';
import { ID_CHECK , WEB_URL } from '@/lib/config';
import { WeekNumbersCard } from '@/features/week-numbers';
import { TourTarget, useTour } from '@/features/tour';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CREDIBILITY_INDICATORS, INTENTION_SHORT, INTERESTS, locationLabel, NIGERIAN_STATES, RELATIONSHIP_STATUS_KEYS, RELATIONSHIP_STATUSES, workLine, type Interest, type DiscoverView, type ParticipantView, type RelationshipStatus } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { setParticipation } from '@/lib/participation';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { forgetPeople } from '@/lib/people';
import { usePlus } from '@/lib/plus';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { ask, confirm, showActionSheet } from '@/ui/action-sheet';
import { promptInstall, useInstallKind } from '@/lib/pwa';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Text } from '@/ui/primitives';
import { AppearancePicker } from '@/features/appearance-picker';
import { WorkSheet } from '@/features/work-question';
import { EditSheet, type EditSheetConfig } from '@/features/edit-sheet';
import { useCallback, useEffect, useRef, useState } from 'react';
import { biometry, setUnlockOn, unlockOn, type Biometry } from '@/lib/unlock';
import { Skeleton } from '@/ui/skeleton';
import { CompanionCard } from '@/features/word-of-the-day';
import { checkInsOn, previewCheckIn, setCheckInsOn } from '@/features/companion-check-in';
import { Toggle } from '@/ui/toggle';

/** You: a big card of how you look to others, how complete you are, and everything editable in place. */
const STATUS_ICONS: Record<RelationshipStatus, IconName> = { SINGLE: 'person', IN_RELATIONSHIP: 'heartLine', ENGAGED: 'sparklesLine', MARRIED: 'people' };

export default function Profile() {
  const c = useColors();
  const scroll = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  const { me, signOut, refreshMe } = useSession();
  const { data, setData, error, setError, refresh, refreshing } = useLoad(() => api<ParticipantView>('/participants/me'));
  // Dating-only rows: for singles taking part in matchmaking (ADR 0048).
  const invite = useInvite();
  const dating = !!data && !data.recommenderOnly && data.status !== 'NOT_STARTED' && data.status !== 'WITHDRAWN';

  /** Private, never shown to anyone. Saying you're not single leaves matchmaking, so it asks first. */
  function changeStatus() {
    if (!data) return;
    const save = async (status: RelationshipStatus) => {
      try {
        const v = await api<ParticipantView>('/participants/me/relationship-status', { method: 'PUT', body: { status } });
        setData(v);
        setParticipation(v);
        haptic.success();
      } catch (e) {
        setError(errorMessage(e));
      }
    };
    showActionSheet(
      'Relationship status',
      'Private. Only singles take part in matchmaking; everyone can help friends.',
      RELATIONSHIP_STATUS_KEYS.map((k) => ({
        label: RELATIONSHIP_STATUSES[k],
        icon: STATUS_ICONS[k],
        selected: k === data.relationshipStatus,
        onPress: () => {
          if (k !== 'SINGLE' && dating) {
            // iOS: let the first sheet close before the next opens.
            setTimeout(
              () =>
                confirm(
                  'Leave matchmaking?',
                  'You’ll help friends as a matchmaker. Your dating profile, photos and circle places are removed, and nobody is told why.',
                  'Leave Matchmaking',
                  () => void save(k),
                ),
              450,
            );
          } else void save(k);
        },
      })),
    );
  }
  const [sheet, setSheet] = useState<EditSheetConfig | null>(null);
  const editName = () =>
    setSheet({
      title: 'Your name',
      value: me?.preferredName ?? '',
      placeholder: 'What friends call you',
      maxLength: 40,
      minLength: 2,
      hint: 'Shown to friends and matches.',
      save: async (v) => {
        await api('/auth/me', { method: 'PATCH', body: { preferredName: v } });
        await refreshMe();
      },
    });
  const [workOpen, setWorkOpen] = useState(false);
  const editBio = (seed?: string) =>
    setSheet({
      title: 'About me',
      value: data?.bio ?? '',
      initial: data?.bio ? undefined : seed,
      placeholder: 'What would your friends say about you?',
      maxLength: 300,
      multiline: true,
      save: async (v) => {
        setData(await api<ParticipantView>('/participants/me/basics', { method: 'PATCH', body: { bio: v || null } }));
      },
    });
  const web = (path: string) => () => void WebBrowser.openBrowserAsync(`${WEB_URL}${path}`, { controlsColor: c.tint });
  const edit = (step: string) => () => router.push(`/onboarding/${step}`);
  const name = me?.preferredName ?? 'You';
  const tour = useTour();
  /** The tour for who you are today: whether there's anyone in Discover decides the swipe steps. */
  const replayTour = async () => {
    haptic.tap();
    const helper = !!data?.recommenderOnly;
    const active = !helper && data?.status === 'ACTIVE';
    const people = active ? await api<DiscoverView>('/discover').then((d) => d.cards.length > 0).catch(() => false) : false;
    tour.start({ helper, active, people });
  };
  // Replies from the team you haven't read (ADR 0053).
  const [helpUnread, setHelpUnread] = useState(0);
  useFocusEffect(
    useCallback(() => {
      void api<{ unread: number }>('/help/requests/unread')
        .then((r) => setHelpUnread(r.unread))
        .catch(() => undefined);
    }, []),
  );

  return (
    <RefreshScroll ref={scroll} onRefresh={refresh} refreshing={refreshing}
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: 140 }}
      showsVerticalScrollIndicator={false}
    >
      {error ? <Banner message={error} /> : null}

      {data ? (
        <>
          <Hero view={data} name={name} onEditPhotos={edit('photos')} />
          <Strength view={data} onWork={() => setWorkOpen(true)} />

          <Heading title="Word for the day" />
          <View style={{ paddingHorizontal: space.lg }}>
            <CompanionCard />
          </View>

          {data.status === 'ACTIVE' ? (
            <>
              <Heading title="Who can see me" />
              <TourTarget id="you.open" scroll={scroll}>
                <OpenSwitch pool={data.pool} onChange={(pool) => setData((d) => (d ? { ...d, pool } : d))} />
              </TourTarget>
              <WeekNumbersCard />
            </>
          ) : null}

          <Heading title="About you" />
          <AboutYou view={data} edit={edit} onEditBio={editBio} onWork={() => setWorkOpen(true)} />

          <PhotoStrip view={data} />

          {data.indicators.length ? (
            <>
              <Heading title="Trust" hint="Shown separately, never as one score." />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
                {data.indicators.map((k) => (
                  <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: `${c.green}1F` }}>
                    <Icon name="checkCircle" size={14} color={c.green} />
                    <Text variant="subheadline" weight="700" style={{ color: c.green }}>
                      {CREDIBILITY_INDICATORS[k].label}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </>
      ) : !error ? (
        <Skeleton kind="profile" />
      ) : null}

      <Heading title="Appearance" />
      <View style={{ paddingHorizontal: space.lg }}>
        <AppearancePicker />
      </View>

      <Heading title="Account" />
      <View style={{ marginHorizontal: space.lg, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            editName();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Name: ${me?.preferredName ?? 'not set'}. Edit`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
        >
          <PersonPhoto own position={0} version={data?.photos.find((ph) => ph.position === 0)?.updatedAt} style={{ width: 52, height: 52, borderRadius: 26 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight="700" numberOfLines={1} style={{ fontSize: 19, fontFamily: rounded }}>
              {me?.preferredName ?? 'Add your name'}
            </Text>
            <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
              {me?.emailMasked ?? ''}
            </Text>
          </View>
          <EditPill label="Edit" />
        </Pressable>
        <PlusRow />
        <AccountRow icon="personAdd" title="Add a Friend" onPress={() => router.push('/friends/add')} />
        <AccountRow icon="star" title="Your Badges" onPress={() => router.push('/badges')} />
        {dating ? <AccountRow icon="heartLine" title="Your Love Type" onPress={() => router.push('/love-profile')} /> : null}
        <AccountRow icon="invite" title="Invite Friends" detail={invite?.bonus ? `+${invite.bonus} each` : undefined} onPress={() => router.push({ pathname: '/invite', params: { moment: dating ? 'general' : 'matchmaker' } })} />
        {data ? <AccountRow icon="heartLine" title="Relationship status" detail={data.relationshipStatus ? RELATIONSHIP_STATUSES[data.relationshipStatus] : 'Add'} onPress={changeStatus} /> : null}
        {dating ? <AccountRow icon="quoteLine" title="Prompts" onPress={() => router.push('/prompts')} /> : null}
        <PlusSettingsRow dating={dating} />
        {dating && ID_CHECK ? <AccountRow icon="shieldLine" title={data.verificationStatus === 'VERIFIED' ? 'ID verified' : 'Verify your ID'} onPress={() => router.push('/verify')} /> : null}
        <AccountRow icon="helpLine" title="Help" detail={helpUnread ? `${helpUnread} new` : undefined} onPress={() => router.push('/help')} />
        <AccountRow icon="lockLine" title="Privacy and data" onPress={() => router.push('/privacy')} />
        {dating ? <AccountRow icon="lockShieldLine" title="Genotype (private)" onPress={() => router.push('/genotype')} /> : null}
        <UnlockRow />
        <CheckInsRow />
        <InstallRow />
      </View>

      <Pressable
        onPress={() =>
          confirm('Sign out?', '', 'Sign Out', () => {
            forgetPeople();
            setError(undefined);
            void signOut();
          })
        }
        accessibilityRole="button"
        style={({ pressed }) => ({ marginHorizontal: space.lg, marginTop: space.lg, height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: pressed ? `${c.red}26` : `${c.red}14` })}
      >
        <Icon name="exit" size={15} color={c.red} />
        <Text variant="headline" weight="700" style={{ color: c.red }}>
          Sign out
        </Text>
      </Pressable>
      {/* Rarely needed, so out of the way: small links instead of more rows. */}
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.sm, marginTop: space.lg }}>
        <Pressable onPress={() => void replayTour()} hitSlop={8} accessibilityRole="button">
          <Text variant="footnote" weight="600" color="secondaryLabel">Take the tour</Text>
        </Pressable>
        <Text variant="footnote" color="tertiaryLabel">·</Text>
        <Pressable onPress={web('/legal')} hitSlop={8} accessibilityRole="button">
          <Text variant="footnote" weight="600" color="secondaryLabel">Terms and Privacy</Text>
        </Pressable>
      </View>
      <Text variant="caption1" color="tertiaryLabel" align="center" style={{ marginTop: space.sm }}>
        MyAlárinà {Constants.expoConfig?.version ?? ''}
      </Text>
      <EditSheet config={sheet} onClose={() => setSheet(null)} />
      {data ? <WorkSheet open={workOpen} view={data} onClose={() => setWorkOpen(false)} onSaved={setData} /> : null}
    </RefreshScroll>
  );
}

/** How you look to others: your main photo, big, with your name over it. */
function Hero({ view, name, onEditPhotos }: { view: ParticipantView; name: string; onEditPhotos: () => void }) {
  const { width } = useScreen();
  const h = Math.min(520, Math.round((width - space.lg * 2) * 1.18));
  const main = view.photos.find((p) => p.position === 0);
  const status = view.status === 'ACTIVE' && view.pool.status === 'PAUSED' ? { label: 'Paused', color: '#C7C7CC' } : view.status === 'ACTIVE' ? { label: 'Active', color: '#30D158' } : view.status === 'WITHDRAWN' ? { label: 'Helping friends', color: '#C7C7CC' } : { label: 'Not set up', color: '#FFFFFF' };
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={{ marginHorizontal: space.lg }}>
      <Pressable
        onPress={() => {
          haptic.tap();
          if (main) router.push('/preview');
          else onEditPhotos();
        }}
        accessibilityRole="button"
        accessibilityLabel={main ? 'Preview your profile' : 'Add your main photo'}
        style={({ pressed }) => ({ height: h, borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.985 : 1 }] })}
      >
        {main ? (
          <PersonPhoto own position={0} version={main.updatedAt} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#F2454B' }]} />
        )}
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', 'transparent', 'rgba(0,0,0,0.75)']} locations={[0, 0.22, 0.5, 1]} style={StyleSheet.absoluteFill} />

        <View style={{ position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={styles.glassPill}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: status.color }} />
            <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
              {status.label}
            </Text>
          </View>
          {main ? (
            <View style={styles.glassPill}>
              <Icon name="eye" size={13} color="#FFFFFF" />
              <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
                Preview
              </Text>
            </View>
          ) : null}
        </View>

        {!main ? (
          <View style={{ position: 'absolute', top: '32%', left: 0, right: 0, alignItems: 'center', gap: space.sm }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)' }}>
              <Icon name="camera" size={26} color="#FFFFFF" />
            </View>
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              Add your main photo
            </Text>
          </View>
        ) : null}

        <View style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: space.xl, gap: 4 }}>
          <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 40, lineHeight: 44, letterSpacing: -1 }}>
            {name.split(' ')[0]}
            {view.age ? <Text weight="300" style={{ color: '#FFFFFF', fontSize: 36 }}>{`  ${view.age}`}</Text> : null}
          </Text>
          {view.state ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="location" size={14} color="rgba(255,255,255,0.9)" />
              <Text variant="callout" weight="600" style={{ color: 'rgba(255,255,255,0.9)' }}>
                {locationLabel(view.state, view.area)}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <Text variant="caption1" color="tertiaryLabel" align="center" style={{ marginTop: space.sm }}>
        {main ? 'Tap to see yourself the way others do' : ''}
      </Text>
    </Animated.View>
  );
}

/** How complete your profile is, as steps you can tap. */
function Strength({ view, onWork }: { view: ParticipantView; onWork: () => void }) {
  const c = useColors();
  const steps: { done: boolean; label: string; step: string }[] = [
    ...(started(view) ? [{ done: !!view.work, label: 'Work', step: 'work' }] : []),
    { done: view.photos.length >= 2, label: '2+ photos', step: 'photos' },
    { done: !!view.bio, label: 'About me', step: 'photos' },
    { done: !!view.intention, label: 'Looking for', step: 'intention' },
    { done: view.preferences.interests.length >= 3, label: '3+ interests', step: 'interests' },
    { done: !!view.state, label: 'Area', step: 'about' },
    ...(ID_CHECK ? [{ done: view.verificationStatus === 'VERIFIED', label: 'ID check', step: 'verify' }] : []),
  ];
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  if (done === steps.length) return null;
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <Text weight="800" style={{ fontSize: 34, lineHeight: 38, color: c.tint }}>
          {Math.round((done / steps.length) * 100)}%
        </Text>
        <Text variant="subheadline" weight="700" color="secondaryLabel" style={{ marginBottom: 5 }}>
          profile strength
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {steps.map((s) => (
          <View key={s.label} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: s.done ? c.tint : c.fill }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {steps.map((s) => (
          <Pressable
            key={s.label}
            disabled={s.done}
            onPress={() => s.step === 'work' ? onWork() : router.push(s.step === 'verify' ? '/verify' : s.step === 'prompts' ? '/prompts' : `/onboarding/${s.step}`)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: s.done ? `${c.green}1A` : s === next ? c.tintedFill : c.fill, opacity: pressed ? 0.7 : 1 })}
          >
            <Icon name={s.done ? 'check' : 'plus'} size={11} color={s.done ? c.green : s === next ? c.tint : c.secondaryLabel} />
            <Text variant="footnote" weight="700" style={{ color: s.done ? c.green : s === next ? c.tint : c.secondaryLabel }}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md, gap: 2 }}>
      <Text weight="700" style={{ fontSize: 21, letterSpacing: -0.2, fontFamily: rounded }}>
        {title}
      </Text>
      {hint ? (
        <Text variant="footnote" color="secondaryLabel">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}



const styles = StyleSheet.create({
  kicker: { letterSpacing: 0.8 },
  glassPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(18,18,22,0.45)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' },
});

/** Work goes on a dating profile, so it's asked once there is one. */
const started = (v: ParticipantView) => v.status === 'ONBOARDING' || v.status === 'ACTIVE';

const LIFESTYLE_KEYS = ['hasChildren', 'wantsChildren', 'smoking', 'drinking', 'relocation', 'familyInvolvement', 'intercultural'] as const;

/** Your words, then the basics as one clean list, then your interests. Everything opens its editor. */
function AboutYou({ view, edit, onEditBio, onWork }: { view: ParticipantView; edit: (step: string) => () => void; onEditBio: (seed?: string) => void; onWork: () => void }) {
  const c = useColors();
  const p = view.preferences;
  const answered = LIFESTYLE_KEYS.filter((k) => p[k] !== null).length;
  const meet = p.ageMin && p.ageMax ? `${p.ageMin}–${p.ageMax}${p.partnerStates.length ? ` · ${p.partnerStates.length === 1 ? NIGERIAN_STATES[p.partnerStates[0]!] : `${p.partnerStates.length} states`}` : ' · Anywhere'}` : null;
  const rows: { icon: IconName; title: string; value: string | null; step: string }[] = [
    ...(started(view) ? [{ icon: 'workLine' as IconName, title: 'Work', value: workLine(view.work), step: 'work' }] : []),
    { icon: 'heartLine', title: 'Looking for', value: view.intention ? INTENTION_SHORT[view.intention.intention] : null, step: 'intention' },
    { icon: 'pinLine', title: 'Lives in', value: view.state ? locationLabel(view.state, view.area) : null, step: 'about' },
    { icon: 'slidersLine', title: 'Wants to meet', value: meet, step: 'partner' },
    { icon: 'leafLine', title: 'Lifestyle', value: answered ? `${answered} of ${LIFESTYLE_KEYS.length} answered` : null, step: 'values' },
  ];
  return (
    <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
      <BioCard bio={view.bio} onEdit={onEditBio} />

      <View style={{ borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <Pressable
            key={r.title}
            onPress={() => {
              haptic.tap();
              if (r.step === 'work') onWork();
              else edit(r.step)();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${r.title}: ${r.value ?? 'not set'}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
          >
            <RowIcon name={r.icon} />
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 62, paddingRight: space.lg, borderBottomWidth: i < rows.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: c.separator }}>
              <View style={{ flex: 1, gap: 1 }}>
                <Text variant="caption1" weight="500" color="secondaryLabel">
                  {r.title}
                </Text>
                <Text weight="600" numberOfLines={1} style={{ fontSize: 17, fontFamily: rounded, color: r.value ? c.label : c.tint }}>
                  {r.value ?? 'Add'}
                </Text>
              </View>
              <Icon name="chevron" size={13} color={c.tertiaryLabel} />
            </View>
          </Pressable>
        ))}
      </View>

      <Pressable
        onPress={() => {
          haptic.tap();
          edit('interests')();
        }}
        accessibilityRole="button"
        accessibilityLabel="Edit interests"
        style={({ pressed }) => ({ padding: space.lg, gap: space.md, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.985 : 1 }] })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="star" size={13} color={c.marigold} />
            <Text variant="subheadline" weight="600" color="secondaryLabel" style={{ fontFamily: rounded }}>
              Interests{p.interests.length ? ` · ${p.interests.length}` : ''}
            </Text>
          </View>
          <EditPill label={p.interests.length ? 'Edit' : 'Add'} />
        </View>
        {p.interests.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(p.interests as Interest[]).map((k, i) => (
              <View key={k} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: i % 3 === 0 ? c.tintedFill : c.fill }}>
                <Text variant="subheadline" weight="600" style={{ fontFamily: rounded, color: i % 3 === 0 ? c.tint : c.label }}>
                  {INTERESTS[k]}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text variant="body" color="tertiaryLabel">
            Pick a few things you love.
          </Text>
        )}
      </Pressable>
    </View>
  );
}

function EditPill({ label }: { label: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: c.tintedFill }}>
      <Icon name={label === 'Add' ? 'plus' : 'pencil'} size={10} color={c.tint} />
      <Text variant="footnote" weight="800" style={{ color: c.tint }}>
        {label}
      </Text>
    </View>
  );
}

/** Your photos, small: one row of thumbnails. Managing them happens on their own screen. */
function PhotoStrip({ view }: { view: ParticipantView }) {
  const c = useColors();
  const shown = view.photos.filter((x) => x.discover).length;
  const open = () => {
    haptic.tap();
    router.push('/photos');
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title3" weight="800">
            Photos
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {view.photos.length} of 6 · {shown} in Discover
          </Text>
        </View>
        <Pressable onPress={open} hitSlop={8} accessibilityRole="button" accessibilityLabel="Manage photos">
          <EditPill label="Manage" />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
        {view.photos.map((ph) => (
          <Pressable key={ph.position} onPress={open} accessibilityRole="button" accessibilityLabel={`Photo ${ph.position + 1}${ph.discover ? ', in Discover' : ''}`} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}>
            <PersonPhoto own position={ph.position} version={ph.updatedAt} style={{ width: 84, height: 112, borderRadius: 18 }} />
            {ph.discover ? (
              <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 2, borderColor: '#FFFFFF' }}>
                <Icon name="sparkles" size={9} color="#FFFFFF" />
              </View>
            ) : null}
          </Pressable>
        ))}
        {view.photos.length < 6 ? (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Add a photo" style={({ pressed }) => ({ width: 84, height: 112, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.fillStrong, backgroundColor: pressed ? c.fill : 'transparent' })}>
            <Icon name="plus" size={18} color={c.secondaryLabel} />
          </Pressable>
        ) : null}
      </ScrollView>
    </>
  );
}

/** Private Mode and travel: only once Plus can be had (someone has it, or people are asked to pay). */
function PlusSettingsRow({ dating }: { dating: boolean }) {
  const plus = usePlus();
  if (!dating || !plus || (!plus.paywall && !plus.plus)) return null;
  return <AccountRow icon="privateEye" title="Private Mode and travel" detail="Plus" onPress={() => router.push('/plus-settings')} />;
}

/** MyAlárinà Plus (ADR 0065): hidden while nobody is asked to pay, unless they have it. */
function PlusRow() {
  const plus = usePlus();
  if (!plus || (!plus.paywall && !plus.plus)) return null;
  return <AccountRow icon="sparklesLine" title="MyAlárinà Plus" detail={plus.plus ? 'On' : 'Get Plus'} onPress={() => router.push('/plus')} />;
}

/** Web build only: put MyAlárinà on the home screen or desktop. Hidden once it's installed. */
function InstallRow() {
  const kind = useInstallKind();
  if (!kind) return null;
  const onPress =
    kind === 'prompt'
      ? () => void promptInstall()
      : () => ask('Add to Home Screen', 'Tap Share, then Add to Home Screen.', [{ text: 'OK' }]);
  return <AccountRow icon="installLine" title="Install the app" onPress={onPress} />;
}

/** Every account row's icon sits in the same slot, so titles and dividers line up. */
function RowIcon({ name }: { name: IconName }) {
  const c = useColors();
  return (
    // One look for every settings row on this page: a thin outline symbol, one size, one colour.
    <View style={{ width: 28, alignItems: 'center' }}>
      <Icon name={name} size={20} color={c.label} weight="regular" />
    </View>
  );
}

/** Check-ins from the companion (ADR 0044): on unless you turn them off. */
function CheckInsRow() {
  const c = useColors();
  const [on, setOn] = useState<boolean>();
  useEffect(() => {
    void checkInsOn().then(setOn);
  }, []);
  if (on === undefined) return null;
  return (
    <Pressable
      // Development only: hold to see a check-in now.
      onLongPress={
        __DEV__
          ? () => {
              haptic.tap();
              previewCheckIn();
            }
          : undefined
      }
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg }}
    >
      <RowIcon name="bubbleLine" />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingRight: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text weight="500" numberOfLines={1} style={{ fontSize: 17, fontFamily: rounded }}>
            Companion check-ins
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {on ? 'Now and then, a quick hello' : 'Off'}
          </Text>
        </View>
        <Toggle
          value={on}
          onValueChange={(v) => {
            haptic.tap();
            setOn(v);
            void setCheckInsOn(v);
          }}
          trackColor={{ false: c.fillStrong, true: c.green }}
          ios_backgroundColor={c.fillStrong}
          accessibilityLabel="Companion check-ins"
        />
      </View>
    </Pressable>
  );
}

/** Face ID / fingerprint to open the app. Only on a phone that has it set up. */
function UnlockRow() {
  const c = useColors();
  const [bio, setBio] = useState<Biometry>();
  const [on, setOn] = useState(true);
  useEffect(() => {
    void Promise.all([biometry(), unlockOn()]).then(([b, o]) => {
      setBio(b);
      setOn(o);
    });
  }, []);
  if (!bio?.available) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg }}>
      <RowIcon name={bio.face ? 'faceId' : 'fingerprint'} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingRight: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text weight="500" numberOfLines={1} style={{ fontSize: 17, fontFamily: rounded }}>
            Unlock with {bio.label}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {on ? 'Asked each time the app opens' : 'Off'}
          </Text>
        </View>
        <Toggle
          value={on}
          onValueChange={(v) => {
            haptic.tap();
            setOn(v);
            void setUnlockOn(v);
          }}
          // The system's own on/off look, so the knob never disappears into the track in dark mode.
          trackColor={{ false: c.fillStrong, true: c.green }}
          ios_backgroundColor={c.fillStrong}
          accessibilityLabel={`Ask for ${bio.label} when the app opens`}
        />
      </View>
    </View>
  );
}

function AccountRow({ icon, title, detail, onPress }: { icon: IconName; title: string; detail?: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}: ${detail}` : title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
    >
      <RowIcon name={icon} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingRight: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <Text weight="500" style={{ flex: 1, fontSize: 17, fontFamily: rounded }}>
          {title}
        </Text>
        {detail ? (
          <Text variant="subheadline" color="secondaryLabel" style={{ marginRight: space.sm }}>
            {detail}
          </Text>
        ) : null}
        <Icon name="chevron" size={13} color={c.tertiaryLabel} />
      </View>
    </Pressable>
  );
}

const BIO_STARTERS = ['My friends say I’m…', 'A perfect Sunday is…', 'Ask me about…'];

/** Your own words, front and centre: a soft card with a big quote mark, or starters if it's empty. */
function BioCard({ bio, onEdit }: { bio: string | null; onEdit: (seed?: string) => void }) {
  const c = useColors();
  const dark = useIsDark();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onEdit();
      }}
      // On the web a button can't hold the starter buttons inside it, so the card is a plain clickable area there.
      accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
      accessibilityLabel={bio ? `About me: ${bio}. Edit` : 'Write a line about you'}
      style={({ pressed }) => ({ borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.985 : 1 }] })}
    >
      <LinearGradient colors={dark ? ['#2A1D22', '#2A1D22'] : ['#FFF1EC', '#FFF1EC']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text weight="800" style={{ position: 'absolute', top: -18, left: 14, fontSize: 120, lineHeight: 140, color: c.tint, opacity: 0.12, fontFamily: rounded }} accessible={false}>
        “
      </Text>
      <View style={{ padding: space.lg, paddingTop: space.lg + 4, gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="footnote" weight="700" style={{ flex: 1, color: c.tint, letterSpacing: 0.3 }}>
            About me
          </Text>
          <Icon name="pencil" size={16} color={c.tint} />
        </View>
        {bio ? (
          <Text weight="500" style={{ fontSize: 19, lineHeight: 28, letterSpacing: -0.1, color: c.label, fontFamily: rounded }}>
            {bio}
          </Text>
        ) : (
          <>
            <Text weight="500" style={{ fontSize: 19, lineHeight: 26, color: c.secondaryLabel, fontFamily: rounded }}>
              Say something only you would say.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {BIO_STARTERS.map((t) => (
                <Pressable
                  key={t}
                  onPress={() => {
                    haptic.tap();
                    onEdit(t.replace('…', ' '));
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => ({ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', backgroundColor: pressed ? c.tintedFill : dark ? c.fill : '#FFFFFF', borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator })}
                >
                  <Text variant="footnote" weight="600">
                    {t}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        {bio ? (
          <Text variant="caption1" color="tertiaryLabel">
            {bio.length}/300 · Friends and matches see this
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
