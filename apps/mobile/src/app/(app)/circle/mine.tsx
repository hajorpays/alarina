import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { CIRCLE_COVER_KEYS, CIRCLE_COVERS, ENTRY_REQUIREMENTS, NIGERIAN_STATES, REQUIREMENT_LABELS, VISITOR_MODE_LABELS, VISIBILITY_LABELS, VOUCH_LABELS, type VouchConfirm, type CircleVisibility, type EntryRequirement, type FriendView, type MyCircleView, type MyRecommenderStatus, type OwnerMemberView, type VisitorPassMode } from '@alarina/shared';
import { VouchSheet } from '@/features/vouch-confirms';
import { api, errorMessage } from '@/lib/api';
import { FriendAvatar } from '@/features/friend-ui';
import { BecomeRecommender, canVouch, recommenderPath } from '@/features/become-recommender';

import { useLoad } from '@/lib/use-load';
import { radius, rounded, space, type as typeRamp } from '@/theme/tokens';
import { CircleCover, COVER_IMAGES, RequestCard } from '@/features/circle-ui';
import { minePath, setActiveCircle } from '@/features/active-circle';
import { useColors } from '@/theme/use-theme';
import { showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Screen, Text, ErrorState } from '@/ui/primitives';
import { Toggle } from '@/ui/toggle';
import { matches, NoResults, SearchField } from '@/ui/search-field';

/** The fewest friends you pick to start a circle (ADR 0036; the server checks too). */
const MIN_FRIENDS = 2;

/**
 * Your circle (ADR 0031): approve join requests with a vouch, give a friend a 7-day pass to see
 * the others, offer a Spotlight (they must agree), or remove someone.
 */
/** "More settings": the rules most coordinators never change, with what they're set to now. */
function MoreToggle({ open, summary, onPress }: { open: boolean; summary: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`More settings. ${summary}`}
      style={({ pressed }) => ({
        marginHorizontal: space.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card - 6,
        borderCurve: 'continuous',
        backgroundColor: pressed ? c.surfacePressed : c.surface,
      })}
    >
      <Icon name="sliders" size={20} color={c.secondaryLabel} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="700">
          More settings
        </Text>
        <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
          {summary}
        </Text>
      </View>
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
        <Icon name="chevronDown" size={14} color={c.tertiaryLabel} />
      </View>
    </Pressable>
  );
}

export default function MyCircle() {
  const c = useColors();
  // `new`: start another circle (ADR 0033), with its own name, members and settings.
  const fresh = useLocalSearchParams<{ new?: string }>().new === '1';
  // Approved to start circles? Asked once; a failure here never blocks (the server decides).
  const [standing, setStanding] = useState<MyRecommenderStatus | null>();
  const loadStanding = () => api<MyRecommenderStatus>(recommenderPath).then(setStanding, () => setStanding(null));
  useEffect(() => {
    void loadStanding();
  }, []);
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(() =>
    fresh ? Promise.resolve(null) : api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle),
  );
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [membersBrowse, setMembersBrowse] = useState(true);
  const [visibility, setVisibility] = useState<CircleVisibility>('FRIENDS');
  const [visitors, setVisitors] = useState<VisitorPassMode>('AUTO');
  const [requirements, setRequirements] = useState<EntryRequirement[]>([]);
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<string>();
  // The rarely-changed rules sit under "More settings", closed until wanted.
  const [more, setMore] = useState(false);
  // Applied and waiting (ADR 0064): you may set up your circle now; invites go out on approval.
  const [settingUp, setSettingUp] = useState(false);
  const pending = standing?.approvalRequired === true && standing.status === 'PENDING';

  // Fill the form once per saved version of the circle (derived state, set during render).
  const [seeded, setSeeded] = useState<string>();
  const version = data ? JSON.stringify(data.circle) : undefined;
  if (data && version !== seeded) {
    setSeeded(version);
    setName(data.circle.name ?? '');
    setBio(data.circle.bio ?? '');
    setMembersBrowse(data.circle.membersBrowse);
    setVisibility(data.circle.visibility);
    setVisitors(data.circle.visitorPasses);
    setRequirements(data.circle.requirements);
  }
  const toggleRequirement = (k: EntryRequirement, on: boolean) => setRequirements((rs) => (on ? [...rs.filter((x) => x !== k), k] : rs.filter((x) => x !== k)));
  // Empty is fine: it shows as "<your name>'s Singles Circle" and follows your name.
  const nameOk = name.trim().length !== 1;

  async function run(key: string, fn: () => Promise<MyCircleView>, done?: string) {
    setBusy(key);
    setError(undefined);
    setNotice(undefined);
    try {
      const next = await fn();
      setActiveCircle(next.circle.id);
      setData(next);
      // Created: from now on this page is that circle.
      if (fresh) router.setParams({ new: '0' });
      haptic.success();
      if (done) setNotice(done);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  const save = () =>
    run('save', () =>
      data
        ? api<MyCircleView>(minePath(), { method: 'PUT', body: { name: name.trim() || null, bio: bio.trim() || null, membersBrowse, visibility, visitorPasses: visitors, requirements, state: data.circle.state ?? 'LAGOS' } })
        : Promise.reject(new Error('Start your circle first.')),
    data ? 'Saved.' : undefined);

  function approve(r: MyCircleView['requests'][number]) {
    const { memberId, name: who } = r;
    if (!r.broughtBy && r.relation === 'NOT_MET') {
      void run(memberId, () => api(`/circles/mine/requests/${memberId}`, { method: 'POST', body: { decision: 'APPROVE' } }));
      return;
    }
    showActionSheet(`How do you know ${who}?`, 'Others in your circle will see this.', [
      { label: VOUCH_LABELS.KNOWN_PERSONALLY, onPress: () => void run(memberId, () => api(`/circles/mine/requests/${memberId}`, { method: 'POST', body: { decision: 'APPROVE', vouch: 'KNOWN_PERSONALLY' } })) },
      { label: VOUCH_LABELS.THROUGH_FRIEND, onPress: () => void run(memberId, () => api(`/circles/mine/requests/${memberId}`, { method: 'POST', body: { decision: 'APPROVE', vouch: 'THROUGH_FRIEND' } })) },
    ]);
  }

  if (data === undefined || (data === null && standing === undefined)) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind={fresh ? 'form' : 'circle'} />;

  if (!data) {
    // ADR 0064: starting a circle is for team-approved recommenders. Everyone else applies first.
    if (!canVouch(standing) && !(pending && settingUp)) {
      return (
        <>
          <Stack.Screen options={{ headerShown: false }} />
          <BecomeRecommender
            onApproved={() => void loadStanding()}
            onSetUp={() => {
              void loadStanding();
              setSettingUp(true);
            }}
          />
        </>
      );
    }
    return (
      <CreateCircle
        held={pending}
        fresh={fresh}
        busy={busy === 'save'}
        error={error}
        onRefresh={refresh}
        refreshing={refreshing}
        onCreate={(body) => void run('save', () => api<MyCircleView>(fresh ? '/circles' : '/circles/mine', { method: fresh ? 'POST' : 'PUT', body }))}
      />
    );
  }

  const { members, requests } = data;
  const passes = members.filter((m) => m.pass).length;
  const shown = members.filter((m) => m.ready && m.shown).length;
  const title = data.circle.name ?? 'My Circle';
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title, headerShown: true }} />

      {/* Cover with the circle's name and numbers on glass. */}
      <View style={{ marginHorizontal: space.lg, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden' }}>
        <CircleCover id={data.circle.id} cover={data.circle.cover} style={{ height: 210 }} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: space.sm }}>
          <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 26, lineHeight: 30, fontFamily: rounded }}>
            {title}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Stat value={members.length} label={members.length === 1 ? 'Member' : 'Members'} />
            <Stat value={shown} label="Shown" />
            {passes ? <Stat value={passes} label="On a pass" /> : null}
          </View>
        </View>
      </View>

      {pending ? <HeldNote /> : null}

      {/* Members live on their own page; here, a single row that opens it. */}
      <MembersEntry members={members} onOpen={() => router.push('/circle/members')} onAdd={() => router.push('/circle/bring')} />

      {error ? <View style={{ marginTop: space.md }}><Banner message={error} /></View> : null}
      {notice ? <View style={{ marginTop: space.md }}><Banner message={notice} tone="green" /></View> : null}

      {requests.length ? (
        <>
          <Heading title="Waiting for you" count={requests.length} />
          <View style={{ gap: space.md }}>
            {requests.map((r) => (
              <RequestCard
                key={r.memberId}
                r={r}
                busy={busy === r.memberId}
                onAccept={() => approve(r)}
                onDecline={() => void run(r.memberId, () => api(`/circles/mine/requests/${r.memberId}`, { method: 'POST', body: { decision: 'DECLINE' } }))}
              />
            ))}
          </View>
        </>
      ) : null}

      <Heading title="Cover" muted />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        {[null, ...CIRCLE_COVER_KEYS].map((k) => {
          const on = (data.circle.cover ?? null) === k;
          return (
            <Pressable
              key={k ?? 'none'}
              onPress={() => {
                haptic.tap();
                void run('cover', () => api<MyCircleView>(minePath(), { method: 'PUT', body: { cover: k } }));
              }}
              disabled={busy === 'cover'}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={k ? `Cover: ${CIRCLE_COVERS[k]}` : 'Cover: plain colour'}
              style={({ pressed }) => ({ width: 78, height: 56, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden', borderWidth: on ? 3 : 0, borderColor: c.tint, transform: [{ scale: pressed ? 0.95 : 1 }] })}
            >
              {k ? <Image source={COVER_IMAGES[k]} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <CircleCover id={data.circle.id} ringScale={0.3} style={{ width: '100%', height: '100%' }} />}
              {on ? (
                <View style={{ position: 'absolute', right: 4, top: 4, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                  <Icon name="check" size={9} color="#FFFFFF" />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      <Heading title="Settings" muted />
      <View style={{ gap: space.md }}>
        <SettingsCard icon="pencil" title="Details">
          <TextInput value={name} onChangeText={setName} maxLength={60} placeholder="Circle name (optional)" placeholderTextColor={c.placeholder} style={[typeRamp.body, inputStyle(c)]} />
          <TextInput value={bio} onChangeText={setBio} maxLength={280} multiline placeholder="About (optional)" placeholderTextColor={c.placeholder} style={[typeRamp.body, inputStyle(c), { minHeight: 80, paddingTop: 12, textAlignVertical: 'top' }]} />
        </SettingsCard>

        <SettingsCard icon="eye" title="Who can see it">
          <OptionList<CircleVisibility>
            value={visibility}
            onChange={setVisibility}
            options={[
              { key: 'PRIVATE', icon: 'lock', label: VISIBILITY_LABELS.PRIVATE, hint: 'Only members know it exists.' },
              { key: 'FRIENDS', icon: 'people', label: VISIBILITY_LABELS.FRIENDS, hint: 'Your friends can find it and ask to join.' },
              { key: 'PUBLIC', icon: 'globe', label: VISIBILITY_LABELS.PUBLIC, hint: 'Anyone can find it and ask. Nobody joins without you.' },
            ]}
          />
        </SettingsCard>

        <MoreToggle
          open={more}
          summary={[
            membersBrowse ? 'Members see everyone' : 'Members need a pass',
            visibility !== 'PRIVATE' ? `Visitors: ${VISITOR_MODE_LABELS[visitors].toLowerCase()}` : null,
            requirements.length ? `${requirements.length} entry ${requirements.length === 1 ? 'rule' : 'rules'}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          onPress={() => {
            haptic.tap();
            setMore((m) => !m);
          }}
        />

        {more ? (
          <SettingsCard icon="people" title="Members">
            <SwitchLine label="Members can see everyone" hint={membersBrowse ? 'Members see everyone who chose to be shown here.' : 'Members need a pass from you to look around.'} value={membersBrowse} onChange={setMembersBrowse} />
          </SettingsCard>
        ) : null}

        {more && visibility !== 'PRIVATE' ? (
          <SettingsCard icon="ticket" title="Visitor passes" hint="24 hours to look around. Visitors only see members who chose to be shown to them.">
            <OptionList<VisitorPassMode>
              value={visitors}
              onChange={setVisitors}
              options={[
                { key: 'OFF', icon: 'block', label: VISITOR_MODE_LABELS.OFF, hint: 'Only members look around.' },
                { key: 'AUTO', icon: 'bolt', label: VISITOR_MODE_LABELS.AUTO, hint: 'Anyone who meets your requirements, once a month. Up to 10 a day.' },
                { key: 'ASK', icon: 'hand', label: VISITOR_MODE_LABELS.ASK, hint: 'You approve each visitor.' },
              ]}
            />
          </SettingsCard>
        ) : null}

        {more ? <Requirements
          value={requirements}
          state={data.circle.state ? NIGERIAN_STATES[data.circle.state] : null}
          onToggle={(k, on) => {
            haptic.tap();
            toggleRequirement(k, on);
          }}
        /> : null}

        <Pressable
          onPress={() => {
            haptic.impact();
            void save();
          }}
          disabled={!nameOk || busy === 'save'}
          accessibilityRole="button"
          style={({ pressed }) => ({ marginHorizontal: space.lg, borderRadius: 26, opacity: nameOk ? 1 : 0.45, transform: [{ scale: pressed ? 0.97 : 1 }] })}
        >
          <View style={{ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              {busy === 'save' ? 'Saving…' : 'Save Changes'}
            </Text>
          </View>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginHorizontal: space.xl, marginTop: space.lg }}>
        <Icon name="lock" size={11} color={c.tertiaryLabel} />
        <Text variant="caption1" color="tertiaryLabel" style={{ flex: 1 }}>
          You never see who passed on whom, or anyone&apos;s chats.
        </Text>
      </View>
    </Screen>
  );
}


function Heading({ title, count }: { title: string; count?: number; muted?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md }}>
      <Text variant="title3" weight="800" style={{ fontFamily: rounded }}>
        {title}
      </Text>
      {count ? (
        <Text variant="headline" weight="600" color="tertiaryLabel">
          {count}
        </Text>
      ) : null}
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, borderRadius: radius.lg, borderCurve: 'continuous', paddingVertical: space.sm, paddingHorizontal: space.md, backgroundColor: 'rgba(18,18,22,0.38)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' }}>
      <Text weight="800" style={{ color: '#FFFFFF', fontSize: 22, lineHeight: 26, fontFamily: rounded }}>
        {value}
      </Text>
      <Text variant="caption1" weight="600" style={{ color: 'rgba(255,255,255,0.85)' }}>
        {label}
      </Text>
    </View>
  );
}


const inputStyle = (c: ReturnType<typeof useColors>) => ({ minHeight: 48, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: c.fill, color: c.label });

function SettingsCard({ icon, title, hint, children }: { icon: IconName; title: string; hint?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <Icon name={icon} size={20} color={c.tint} />
        <View style={{ flex: 1, gap: 2, paddingTop: 5 }}>
          <Text weight="700" style={{ fontSize: 17, fontFamily: rounded }}>
            {title}
          </Text>
          {hint ? (
            <Text variant="footnote" color="secondaryLabel">
              {hint}
            </Text>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}

/** A short list of choices, each with an icon and one line saying what it means. */
function OptionList<T extends string>({ options, value, onChange }: { options: { key: T; icon: IconName; label: string; hint: string }[]; value: T; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              if (on) return;
              haptic.tap();
              onChange(o.key);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${o.label}. ${o.hint}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg + 2, borderCurve: 'continuous', borderWidth: 1.5, borderColor: on ? c.tint : 'transparent', backgroundColor: on ? c.tintedFill : pressed ? c.fillStrong : c.fill })}
          >
            <Icon name={o.icon} size={16} color={on ? c.tint : c.secondaryLabel} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text weight={on ? '700' : '600'} style={{ fontFamily: rounded, color: on ? c.tint : c.label }}>
                {o.label}
              </Text>
              <Text variant="caption1" color="secondaryLabel">
                {o.hint}
              </Text>
            </View>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.fillStrong, backgroundColor: on ? c.tint : 'transparent' }}>
              {on ? <Icon name="check" size={11} color="#FFFFFF" /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function SwitchLine({ label, hint, value, disabled, onChange }: { label: string; hint?: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text weight="600" style={{ fontFamily: rounded }}>
          {label}
        </Text>
        {hint ? (
          <Text variant="caption1" color="secondaryLabel">
            {hint}
          </Text>
        ) : null}
      </View>
      <Toggle
        value={value}
        disabled={disabled}
        onValueChange={(v) => {
          haptic.tap();
          onChange(v);
        }}
        trackColor={{ true: c.tint }}
        accessibilityLabel={label}
      />
    </View>
  );
}

/**
 * Start a circle: a live preview of its cover and name, a cover to pick, and who can see it.
 * `fresh`: another circle beside the ones you run (ADR 0033).
 */
function CreateCircle({
  held,
  fresh,
  busy,
  error,
  onRefresh,
  refreshing,
  onCreate,
}: {
  /** Applied, not yet approved: invites wait until the team says yes. */
  held: boolean;
  fresh: boolean;
  busy: boolean;
  error?: string;
  onRefresh: () => void;
  refreshing: boolean;
  onCreate: (body: { name: string | null; bio: string | null; visibility: CircleVisibility; cover: (typeof CIRCLE_COVER_KEYS)[number] | null; state: 'LAGOS'; members: { userId: string; vouch: 'KNOWN_PERSONALLY'; confirms?: VouchConfirm[] }[] }) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [visibility, setVisibility] = useState<CircleVisibility>('FRIENDS');
  const [cover, setCover] = useState<(typeof CIRCLE_COVER_KEYS)[number] | null>(CIRCLE_COVER_KEYS[0] ?? null);
  const { data: friends } = useLoad(() => api<FriendView[]>('/circles/friends'));
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState('');
  // Picking someone is vouching for them (ADR 0084): what you know is asked as you tap.
  const [said, setSaid] = useState<Record<string, VouchConfirm[]>>({});
  const [vouching, setVouching] = useState<FriendView | null>(null);
  const toggle = (f: FriendView) => {
    haptic.tap();
    if (picked.includes(f.userId)) setPicked((p) => p.filter((x) => x !== f.userId));
    else setVouching(f);
  };
  const trimmed = name.trim();
  const enough = picked.length >= MIN_FRIENDS;
  const ok = (fresh ? trimmed.length >= 2 : trimmed.length !== 1) && enough;
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: fresh ? 'New Circle' : 'Your Circle', headerShown: true }} />
      <VouchSheet
        name={vouching?.name ?? null}
        onClose={() => setVouching(null)}
        onVouch={(confirms) => {
          const id = vouching!.userId;
          setSaid((s) => ({ ...s, [id]: confirms }));
          setPicked((p) => [...p.filter((x) => x !== id), id]);
          setVouching(null);
        }}
      />
      {held ? <HeldNote /> : null}

      {/* Live preview: what people will see. */}
      <Animated.View entering={reduce ? undefined : FadeInDown.duration(420)} style={{ marginHorizontal: space.lg, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 4 }}>
        <CircleCover id={trimmed || 'new-circle'} cover={cover} ringScale={1.1} style={{ height: 210 }} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={{ position: 'absolute', top: space.md, left: space.md, flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: 'rgba(18,18,22,0.45)' }}>
          <Icon name={visibility === 'PUBLIC' ? 'globe' : visibility === 'FRIENDS' ? 'people' : 'lock'} size={11} color="#FFFFFF" />
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            {VISIBILITY_LABELS[visibility]}
          </Text>
        </View>
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 2 }}>
          <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 26, lineHeight: 31, fontFamily: rounded, opacity: trimmed ? 1 : 0.6 }}>
            {trimmed || (fresh ? 'Name your circle' : 'My Circle')}
          </Text>
          <Text variant="footnote" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)' }}>
            {bio.trim() || (fresh ? 'Its own members and settings' : 'Single friends you know personally')}
          </Text>
        </View>
      </Animated.View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md }}>
        {CIRCLE_COVER_KEYS.map((k) => {
          const on = cover === k;
          return (
            <Pressable
              key={k}
              onPress={() => {
                haptic.tap();
                setCover(k);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Cover: ${CIRCLE_COVERS[k]}`}
              style={({ pressed }) => ({ width: 64, height: 64, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', borderWidth: on ? 3 : 0, borderColor: c.tint, transform: [{ scale: pressed ? 0.94 : on ? 1.04 : 1 }] })}
            >
              <Image source={COVER_IMAGES[k]} style={{ width: '100%', height: '100%' }} contentFit="cover" />
            </Pressable>
          );
        })}
      </ScrollView>

      {error ? <Banner message={error} /> : null}

      <View style={{ gap: space.md }}>
        <SettingsCard icon="pencil" title="Name it">
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder={fresh ? 'e.g. Work friends' : 'Empty uses your name'}
            placeholderTextColor={c.placeholder}
            accessibilityLabel="Circle name"
            style={[typeRamp.body, inputStyle(c), { fontSize: 18, fontWeight: '600' }]}
          />
          <TextInput
            value={bio}
            onChangeText={setBio}
            maxLength={280}
            multiline
            placeholder="About (optional)"
            placeholderTextColor={c.placeholder}
            accessibilityLabel="About this circle"
            style={[typeRamp.body, inputStyle(c), { minHeight: 76, paddingTop: 12, textAlignVertical: 'top' }]}
          />
        </SettingsCard>

        <SettingsCard icon="people" title="Who's in it" hint={`Pick at least ${MIN_FRIENDS} friends. Each says yes first.`}>
          {friends === undefined ? (
            <Text variant="subheadline" color="secondaryLabel">
              Loading your friends…
            </Text>
          ) : friends.length < MIN_FRIENDS ? (
            <View style={{ gap: space.md }}>
              <Text variant="subheadline" color="secondaryLabel">
                {friends.length ? 'You need one more friend on MyAlárinà to start a circle.' : `You need ${MIN_FRIENDS} friends on MyAlárinà to start a circle.`}
              </Text>
              <Pressable
                onPress={() => router.push('/friends/add')}
                accessibilityRole="button"
                style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: space.lg, borderRadius: 20, backgroundColor: pressed ? c.surfacePressed : c.fill })}
              >
                <Icon name="personAdd" size={14} color={c.label} />
                <Text variant="subheadline" weight="700">
                  Add friends
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 2 }}>
              <SearchField value={q} onChange={setQ} placeholder="Search friends" style={{ marginBottom: space.sm }} />
              {q.trim() && !friends.some((f) => matches(f.name, q)) ? <NoResults query={q} /> : null}
              {friends.filter((f) => matches(f.name, q)).map((f) => {
                const on = picked.includes(f.userId);
                return (
                  <Pressable
                    key={f.userId}
                    onPress={() => toggle(f)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={f.name}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, opacity: pressed ? 0.7 : 1 })}
                  >
                    <FriendAvatar f={f} size={44} />
                    <Text variant="headline" weight="600" numberOfLines={1} style={{ flex: 1 }}>
                      {f.name}
                    </Text>
                    <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.label : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: c.separator }}>
                      {on ? <Icon name="check" size={12} color={c.background} weight="bold" /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </SettingsCard>

        <SettingsCard icon="eye" title="Who can see it" hint="Nobody gets in without you.">
          <OptionList<CircleVisibility>
            value={visibility}
            onChange={setVisibility}
            options={[
              { key: 'PRIVATE', icon: 'lock', label: VISIBILITY_LABELS.PRIVATE, hint: 'Only members know it exists.' },
              { key: 'FRIENDS', icon: 'people', label: VISIBILITY_LABELS.FRIENDS, hint: 'Your friends can find it and ask to join.' },
              { key: 'PUBLIC', icon: 'globe', label: VISIBILITY_LABELS.PUBLIC, hint: 'Anyone can find it and ask.' },
            ]}
          />
        </SettingsCard>

        <Pressable
          onPress={() => {
            haptic.impact();
            onCreate({ name: trimmed || null, bio: bio.trim() || null, visibility, cover, state: 'LAGOS', members: picked.map((userId) => ({ userId, vouch: 'KNOWN_PERSONALLY' as const, confirms: said[userId] })) });
          }}
          disabled={!ok || busy}
          accessibilityRole="button"
          accessibilityLabel={fresh ? 'Create circle' : 'Start my circle'}
          style={({ pressed }) => ({ marginHorizontal: space.lg, marginTop: space.xs, height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.label, opacity: ok ? (pressed ? 0.85 : 1) : 0.35 })}
        >
          <Icon name="plus" size={14} color={c.background} />
          <Text variant="headline" weight="800" style={{ color: c.background }}>
            {busy ? 'Creating…' : !enough ? `Pick ${MIN_FRIENDS - picked.length} more ${MIN_FRIENDS - picked.length === 1 ? 'friend' : 'friends'}` : `Start with ${picked.length} friends`}
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

/** One row standing in for the members: their faces, the counts, and the way to the full list. */
function MembersEntry({ members, onOpen, onAdd }: { members: OwnerMemberView[]; onOpen: () => void; onAdd: () => void }) {
  const c = useColors();
  const faces = members.slice(0, 5);
  const onPass = members.filter((m) => m.pass).length;
  const unfinished = members.filter((m) => !m.ready).length;
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Pressable
        onPress={() => {
          haptic.tap();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={`See all ${members.length} members`}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
      >
        {faces.length ? (
          <View style={{ flexDirection: 'row' }}>
            {faces.map((m, i) => (
              <View key={m.memberId} style={{ marginLeft: i ? -14 : 0, width: 40, height: 40, borderRadius: 20, borderWidth: 2.5, borderColor: c.surface, overflow: 'hidden', backgroundColor: c.tintedFill, alignItems: 'center', justifyContent: 'center' }}>
                {m.photoCount ? (
                  <PersonPhoto userId={m.userId} style={StyleSheet.absoluteFill} />
                ) : (
                  <Text variant="subheadline" weight="800" style={{ color: c.tint }}>
                    {m.name.charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>
            ))}
          </View>
        ) : (
          <Icon name="people" size={22} color={c.tint} />
        )}
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="800">
            {members.length ? `${members.length} ${members.length === 1 ? 'member' : 'members'}` : 'Ready for its first member'}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {[onPass ? `${onPass} on a pass` : null, unfinished ? `${unfinished} unfinished` : null].filter(Boolean).join(' · ') || (members.length ? 'See everyone' : 'Add a single friend')}
          </Text>
        </View>
        <Icon name="chevron" size={13} color={c.tertiaryLabel} />
      </Pressable>
      <Pressable
        onPress={() => {
          haptic.tap();
          onAdd();
        }}
        accessibilityRole="button"
        accessibilityLabel="Add friends"
        style={({ pressed }) => ({ width: 64, alignSelf: 'stretch', borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.95 : 1 }] })}
      >
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: c.tint }}>
          <Icon name="personAdd" size={17} color="#FFFFFF" />
          <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
            Add
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const REQUIREMENT_ICONS: Record<EntryRequirement, IconName> = {
  EMAIL_VERIFIED: 'envelope',
  ID_VERIFIED: 'shield',
  PROFILE_COMPLETE: 'person',
  INTENTION_SET: 'heart',
  SAME_STATE: 'location',
};

/** Entry requirements as a grid of tiles you tap on and off. MyAlárinà checks them; you see ✓ or ✗. */
function Requirements({ value, state, onToggle }: { value: EntryRequirement[]; state: string | null; onToggle: (k: EntryRequirement, on: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name="shield" size={21} color={c.label} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="800">
            Entry requirements
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {value.length ? `${value.length} on · ` : ''}Checked by MyAlárinà. You see ✓ or ✗ only.
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {ENTRY_REQUIREMENTS.map((k) => {
          const on = value.includes(k);
          const disabled = k === 'SAME_STATE' && !state;
          const label = k === 'SAME_STATE' && state ? `Lives in ${state}` : REQUIREMENT_LABELS[k];
          return (
            <Pressable
              key={k}
              onPress={() => onToggle(k, !on)}
              disabled={disabled}
              accessibilityRole="switch"
              accessibilityState={{ checked: on, disabled }}
              accessibilityLabel={label}
              style={({ pressed }) => ({ width: '48.5%', flexGrow: 1, minHeight: 92, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', borderWidth: on ? 0 : 1.5, borderColor: c.separator, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}
            >
              {on ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#F2454B' }]} /> : null}
              <View style={{ flex: 1, padding: 12, justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Icon name={REQUIREMENT_ICONS[k]} size={18} color={on ? '#FFFFFF' : c.secondaryLabel} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : 'transparent', borderWidth: on ? 0 : 2, borderColor: c.fillStrong }}>
                    {on ? <Icon name="check" size={10} color="#F2454B" /> : null}
                  </View>
                </View>
                <Text variant="subheadline" weight="700" numberOfLines={2} style={{ color: on ? '#FFFFFF' : c.label }}>
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** While the application is with the team: everything is saved, and friends hear once approved. */
function HeldNote() {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, marginBottom: space.md, padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <Icon name="clock" size={18} color={c.tint} />
      <Text variant="subheadline" style={{ flex: 1 }}>
        Set it up now. Your invites go out the moment our team approves you.
      </Text>
    </View>
  );
}
