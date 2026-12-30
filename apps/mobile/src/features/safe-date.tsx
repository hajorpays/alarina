import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { createElement, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  DATE_PLACE_MAX,
  DATE_PLAN_MAX_DAYS_AHEAD,
  EMERGENCY_NUMBER,
  type DatePlanView,
  type FriendView,
} from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { timeOfDay } from '@/lib/format';
import { LocationRefused, startSharingLocation, stopSharingLocation } from '@/lib/safe-date-location';
import { track } from '@/lib/telemetry';
import { space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { SearchField } from '@/ui/search-field';
import { Display, Em } from '@/ui/vibe';
import { WebDateInput } from '@/ui/web-date-input';

/** The app's own font: the page body has none, so a plain input would fall back to Times. */
const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/* ─────────────────────────── Time words ─────────────────────────── */

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** "Today", "Tomorrow", or "Sat 4 Jan". */
export function planDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const days = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / DAY);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "Sat 4 Jan · 7:00 PM": the hero line on every Safe Date card. */
export const planWhen = (iso: string) => `${planDay(iso)} · ${timeOfDay(iso)}`;

/** Opens a phone call to the emergency number (never anything else). */
export function callEmergency() {
  haptic.warning();
  void import('expo-linking')
    .then((L) => L.openURL(`tel:${EMERGENCY_NUMBER}`))
    .catch(() => undefined);
}

/* ─────────────────────────── The card in the chat ─────────────────────────── */

const STATUS: Record<DatePlanView['state'], { label: string; tone: 'coral' | 'quiet' | 'sage' }> = {
  WAITING: { label: 'Waiting', tone: 'quiet' },
  CONFIRMED: { label: 'Confirmed', tone: 'coral' },
  UNDERWAY: { label: 'Out now', tone: 'coral' },
  ENDED: { label: 'Done', tone: 'quiet' },
  CHANGED: { label: 'Changed', tone: 'quiet' },
};

function StatusPill({ plan }: { plan: DatePlanView }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const safe = plan.checkIn?.state === 'SAFE';
  const s = safe ? { label: 'Home safe', tone: 'sage' as const } : STATUS[plan.state];
  const bg =
    s.tone === 'coral' ? c.tintedFill : s.tone === 'sage' ? 'rgba(34, 181, 115, 0.14)' : c.fill;
  const fg = s.tone === 'coral' ? c.tint : s.tone === 'sage' ? c.green : c.secondaryLabel;
  return (
    // Keyed on the label: a new status wipes in, the old one is already gone (exits are quicker).
    <Animated.View
      key={s.label}
      entering={reduce ? undefined : FadeIn.duration(DUR.fast)}
      exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.fast))}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 10,
        height: 26,
        borderRadius: 13,
        backgroundColor: bg,
      }}
    >
      {safe ? <Icon name="check" size={11} color={fg} weight="bold" /> : null}
      <Text variant="caption1" weight="700" style={{ color: fg }}>
        {s.label}
      </Text>
    </Animated.View>
  );
}

/** Your photo and theirs, overlapping. */
function Pair({ otherPhoto, size = 38 }: { otherPhoto: string | null; size?: number }) {
  const c = useColors();
  const ring = {
    width: size + 4,
    height: size + 4,
    borderRadius: (size + 4) / 2,
    borderWidth: 2,
    borderColor: c.surface,
    overflow: 'hidden' as const,
  };
  return (
    <View style={{ flexDirection: 'row' }} accessible={false}>
      <View style={ring}>
        <PersonPhoto own style={{ width: size, height: size, borderRadius: size / 2 }} />
      </View>
      <View style={[ring, { marginLeft: -12 }]}>
        <PersonPhoto
          path={otherPhoto}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      </View>
    </View>
  );
}

/**
 * A Safe First Date card (ADR 0078): a ticket, not a bubble. The day and time are the hero line;
 * the place sits under it. The other person agrees with "Sounds good"; once agreed, each of you
 * may add one safety friend.
 */
export function DatePlanCard({
  plan,
  otherName,
  otherPhoto,
  canAct,
  onChanged,
  onEdit,
  onShare,
}: {
  plan: DatePlanView | undefined;
  otherName: string;
  otherPhoto: string | null;
  /** The chat is open and you may send here. */
  canAct: boolean;
  onChanged: (next?: DatePlanView) => void;
  /** "Change": opens the plan sheet with this plan. */
  onEdit: (plan: DatePlanView) => void;
  /** Add or change your safety friend. */
  onShare: (plan: DatePlanView) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // The card itself is gone (cancelled before it began, or tidied away): one quiet line.
  if (!plan) {
    return (
      <View style={{ alignItems: 'center', paddingVertical: space.sm }}>
        <Text variant="footnote" color="tertiaryLabel">
          Plans changed
        </Text>
      </View>
    );
  }
  const past = plan.state === 'CHANGED' || plan.state === 'ENDED';
  const live = plan.state === 'CONFIRMED' || plan.state === 'UNDERWAY';

  async function confirm() {
    if (!plan) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await api<DatePlanView>(`/date-plans/${plan.id}/confirm`, { method: 'POST' });
      haptic.success();
      onChanged(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)}
      style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, alignItems: 'center' }}
    >
      <Glass
        style={{
          width: '100%',
          maxWidth: 380,
          borderRadius: 24,
          borderCurve: 'continuous',
          padding: space.lg,
          gap: space.md,
          opacity: past ? 0.55 : 1,
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Pair otherPhoto={otherPhoto} />
          <StatusPill plan={plan} />
        </View>

        {/* Follow-through: the card first, its words 50 ms later. */}
        <Animated.View
          entering={reduce ? undefined : FadeIn.duration(DUR.base).delay(stagger(1))}
          style={{ gap: 4 }}
        >
          <Display variant="small" style={{ textDecorationLine: past ? 'line-through' : 'none' }}>
            {planWhen(plan.startsAt)}
          </Display>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="location" size={14} color={c.secondaryLabel} />
            <Text
              variant="subheadline"
              color="secondaryLabel"
              numberOfLines={2}
              style={{ flex: 1 }}
            >
              {plan.place}
            </Text>
          </View>
        </Animated.View>

        {plan.state === 'WAITING' ? (
          <Text variant="caption1" color="tertiaryLabel">
            Either of you can share this plan with one friend, for safety.
          </Text>
        ) : null}

        {error ? <Banner message={error} inline /> : null}

        {plan.state === 'WAITING' && canAct ? (
          plan.canConfirm ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Sounds good"
                size="medium"
                busy={busy}
                onPress={() => void confirm()}
                style={{ flex: 1 }}
              />
              <Button title="Change" kind="plain" size="medium" onPress={() => onEdit(plan)} />
            </View>
          ) : (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text variant="footnote" color="secondaryLabel">{`Sent to ${otherName}`}</Text>
              <Button title="Change" kind="plain" size="small" onPress={() => onEdit(plan)} />
            </View>
          )
        ) : null}

        {live ? (
          <Animated.View
            entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)}
            style={{ gap: space.sm }}
          >
            <View style={{ height: 0.5, backgroundColor: c.separator }} />
            <Pressable
              onPress={() => {
                haptic.tap();
                onShare(plan);
              }}
              disabled={!canAct && !plan.sharedWith}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                minHeight: 44,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon
                name={plan.sharedWith ? 'shield' : 'shieldLine'}
                size={18}
                color={plan.sharedWith ? c.green : c.tint}
              />
              <Text
                variant="headline"
                style={{ flex: 1, color: plan.sharedWith ? c.label : c.tint }}
              >
                {plan.sharedWith ? `${plan.sharedWith.name} has your back` : 'Add a safety friend'}
              </Text>
              <Icon name="chevron" size={13} color={c.tertiaryLabel} />
            </Pressable>
            {plan.sharedWith ? <LocationRow plan={plan} canAct={canAct} onChanged={onChanged} /> : null}
            {plan.otherShared ? (
              <Text
                variant="caption1"
                color="tertiaryLabel"
              >{`${otherName} shared this plan with a friend`}</Text>
            ) : null}
            {plan.checkIn && plan.checkIn.state !== 'SAFE' && plan.state === 'UNDERWAY' ? (
              <Button
                title="I'm home safe"
                size="medium"
                icon="checkCircle"
                onPress={() => router.push('/safe-date')}
              />
            ) : null}
          </Animated.View>
        ) : null}
      </Glass>
    </Animated.View>
  );
}

/**
 * Location for your safety friend only (ADR 0080): from 2 hours before the start until you're
 * home safe, while the app is open. Never your date, never the chat.
 */
function LocationRow({ plan, canAct, onChanged }: { plan: DatePlanView; canAct: boolean; onChanged: (next?: DatePlanView) => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const friend = plan.sharedWith?.name.split(' ')[0] ?? 'your friend';
  const on = !!plan.location.sharedAt;
  if (plan.checkIn?.state === 'SAFE') return null;

  async function toggle() {
    setBusy(true);
    setError(undefined);
    try {
      if (on) {
        await stopSharingLocation(plan.id);
        onChanged({ ...plan, location: { ...plan.location, sharedAt: null } });
      } else {
        const next = await startSharingLocation(plan.id);
        haptic.success();
        track('location_shared');
        onChanged(next);
      }
    } catch (e) {
      setError(e instanceof LocationRefused ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!plan.location.canShare && !on) {
    return (
      <Text variant="caption1" color="tertiaryLabel">
        {`From 2 hours before, you can share your location with ${friend}.`}
      </Text>
    );
  }
  return (
    <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.fast)} style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
        <Icon name="location" size={18} color={on ? c.green : c.tint} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" style={{ color: on ? c.label : c.tint }}>
            {on ? `${friend} can see where you are` : `Share my location with ${friend}`}
          </Text>
          <Text variant="caption1" color="tertiaryLabel">
            {on ? `Updated ${timeOfDay(plan.location.sharedAt!)} · while the app is open` : 'Only them, until you’re home safe.'}
          </Text>
        </View>
        <Button
          title={on ? 'Stop' : 'Share'}
          kind={on ? 'plain' : 'tinted'}
          size="small"
          busy={busy}
          disabled={busy || (!on && !canAct)}
          onPress={() => void toggle()}
        />
      </View>
      {error ? <Banner message={error} inline /> : null}
    </Animated.View>
  );
}

/* ─────────────────────────── The plan sheet ─────────────────────────── */

interface DayOption {
  key: string;
  label: string;
  date: Date | null;
}

/** Today, Tomorrow, the next three days by name, then Pick. */
function dayOptions(now = new Date()): DayOption[] {
  const out: DayOption[] = [];
  for (let i = 0; i < 5; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    out.push({
      key: `d${i}`,
      label:
        i === 0
          ? 'Today'
          : i === 1
            ? 'Tomorrow'
            : d.toLocaleDateString('en-GB', { weekday: 'short' }),
      date: d,
    });
  }
  out.push({ key: 'pick', label: 'Pick', date: null });
  return out;
}

/** Chips with one coral pill that glides to the chosen one (about 160 ms, ease-out, no bounce). */
function GlideChips({
  options,
  value,
  onChange,
}: {
  options: DayOption[];
  value: string;
  onChange: (key: string) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [boxes, setBoxes] = useState<Record<string, { x: number; w: number }>>({});
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  useEffect(() => {
    const b = boxes[value];
    if (!b) return;
    const first = w.value === 0;
    x.value = reduce || first ? b.x : withTiming(b.x, { duration: DUR.fast, easing: EASE_IN });
    w.value = reduce || first ? b.w : withTiming(b.w, { duration: DUR.fast, easing: EASE_IN });
  }, [value, boxes, reduce, x, w]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: w.value }));
  const measure = (key: string) => (e: LayoutChangeEvent) => {
    const { x: bx, width } = e.nativeEvent.layout;
    setBoxes((prev) =>
      prev[key]?.x === bx && prev[key]?.w === width
        ? prev
        : { ...prev, [key]: { x: bx, w: width } },
    );
  };
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6, paddingRight: space.lg }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            left: 0,
            top: 0,
            height: 38,
            borderRadius: 19,
            backgroundColor: c.tint,
          },
          pill,
        ]}
      />
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onLayout={measure(o.key)}
            onPress={() => {
              haptic.tap();
              onChange(o.key);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              height: 38,
              paddingHorizontal: 16,
              borderRadius: 19,
              justifyContent: 'center',
              backgroundColor: on ? 'transparent' : c.fill,
            }}
          >
            <Text variant="subheadline" weight="700" style={{ color: on ? c.onTint : c.label }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The time: the native wheel inline on iPhone, the system clock on Android, the browser's own on the web. */
function TimeInput({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const c = useColors();
  const dark = useIsDark();
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={value}
        mode="time"
        display="spinner"
        minuteInterval={15}
        accentColor={c.tint}
        onChange={(_, d) => d && onChange(d)}
        style={{ height: 150 }}
      />
    );
  }
  if (Platform.OS === 'web') {
    const hh = String(value.getHours()).padStart(2, '0');
    const mm = String(value.getMinutes()).padStart(2, '0');
    return createElement('input', {
      type: 'time',
      step: 900,
      'aria-label': 'Time',
      value: `${hh}:${mm}`,
      onChange: (e: { target: { value: string } }) => {
        const [h, m] = e.target.value.split(':').map(Number);
        if (Number.isFinite(h) && Number.isFinite(m))
          onChange(new Date(value.getFullYear(), value.getMonth(), value.getDate(), h, m));
      },
      style: {
        appearance: 'none',
        border: 'none',
        outline: 'none',
        colorScheme: dark ? 'dark' : 'light',
        background: c.fill,
        color: c.label,
        fontFamily: SYSTEM_FONT,
        fontSize: 22,
        fontWeight: 800,
        height: 56,
        padding: '0 18px',
        borderRadius: 16,
      },
    });
  }
  return (
    <Pressable
      onPress={() =>
        DateTimePickerAndroid.open({
          value,
          mode: 'time',
          is24Hour: false,
          onChange: (e, d) => e.type === 'set' && d && onChange(d),
        })
      }
      accessibilityRole="button"
      style={{
        height: 56,
        borderRadius: 16,
        backgroundColor: c.fill,
        paddingHorizontal: 18,
        justifyContent: 'center',
      }}
    >
      <Text variant="title2" weight="800">
        {timeOfDay(value)}
      </Text>
    </Pressable>
  );
}

function SheetRow({
  icon,
  label,
  children,
}: {
  icon: IconName;
  label: string;
  children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name={icon} size={14} color={c.secondaryLabel} />
        <Text
          variant="footnote"
          weight="700"
          color="secondaryLabel"
          style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}
        >
          {label}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** A sensible first time: 7 PM today if that's still ahead, else 7 PM tomorrow. */
function firstStart(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 19, 0);
  return d.getTime() > now.getTime() + 30 * 60_000 ? d : new Date(d.getTime() + DAY);
}

/**
 * Plan a date (ADR 0078): when, what time, where, with a live preview of the card they'll get.
 * One coral button. Editing an existing plan sends a new card in its place.
 */
export function PlanSheet({
  visible,
  conversationId,
  otherName,
  otherPhoto,
  editing,
  onClose,
  onSent,
}: {
  visible: boolean;
  conversationId: string;
  otherName: string;
  otherPhoto: string | null;
  editing: DatePlanView | null;
  onClose: () => void;
  onSent: (plan: DatePlanView) => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} glass>
      {/* Mounted fresh each time it opens: the plan being changed, or a fresh evening. */}
      {visible ? (
        <PlanBody
          key={editing?.id ?? 'new'}
          conversationId={conversationId}
          otherName={otherName}
          otherPhoto={otherPhoto}
          editing={editing}
          onClose={onClose}
          onSent={onSent}
        />
      ) : null}
    </BottomSheet>
  );
}

function PlanBody({
  conversationId,
  otherName,
  otherPhoto,
  editing,
  onClose,
  onSent,
}: {
  conversationId: string;
  otherName: string;
  otherPhoto: string | null;
  editing: DatePlanView | null;
  onClose: () => void;
  onSent: (plan: DatePlanView) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [now] = useState(() => new Date());
  const days = useMemo(() => dayOptions(now), [now]);
  const [start, setStart] = useState<Date>(() =>
    editing ? new Date(editing.startsAt) : firstStart(now),
  );
  const [day, setDay] = useState(
    () =>
      days.find((d) => d.date && startOfDay(d.date).getTime() === startOfDay(start).getTime())
        ?.key ?? 'pick',
  );
  const [place, setPlace] = useState(editing?.place ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const pickDay = (key: string) => {
    setDay(key);
    const o = days.find((d) => d.key === key);
    if (o?.date)
      setStart(
        (s) =>
          new Date(
            o.date!.getFullYear(),
            o.date!.getMonth(),
            o.date!.getDate(),
            s.getHours(),
            s.getMinutes(),
          ),
      );
  };
  const setTime = (t: Date) =>
    setStart(
      (s) => new Date(s.getFullYear(), s.getMonth(), s.getDate(), t.getHours(), t.getMinutes()),
    );

  const trimmed = place.trim();
  const ahead = start.getTime() > now.getTime();
  const ready = trimmed.length >= 2 && ahead;

  async function send() {
    setBusy(true);
    setError(undefined);
    try {
      const plan = await api<DatePlanView>(`/conversations/${conversationId}/date-plans`, {
        method: 'POST',
        body: { startsAt: start.toISOString(), place: trimmed },
      });
      haptic.success();
      onSent(plan);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function cancelPlan() {
    if (!editing) return;
    setBusy(true);
    try {
      await api(`/date-plans/${editing.id}/cancel`, { method: 'POST' });
      haptic.success();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: space.xl, paddingBottom: space.sm }}
    >
      <Display variant="title">
        {editing ? 'Change the ' : 'Plan a '}
        <Em>date</Em>
      </Display>

      <SheetRow icon="calendarLine" label="When">
        <GlideChips options={days} value={day} onChange={pickDay} />
        {day === 'pick' ? (
          <Animated.View
            entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)}
          >
            <DayPicker
              now={now}
              value={start}
              onChange={(d) =>
                setStart(
                  new Date(
                    d.getFullYear(),
                    d.getMonth(),
                    d.getDate(),
                    start.getHours(),
                    start.getMinutes(),
                  ),
                )
              }
            />
          </Animated.View>
        ) : null}
      </SheetRow>

      <SheetRow icon="clockLine" label="Time">
        <TimeInput value={start} onChange={setTime} />
      </SheetRow>

      <SheetRow icon="location" label="Where">
        <TextInput
          value={place}
          onChangeText={(t) => setPlace(t.slice(0, DATE_PLACE_MAX))}
          placeholder="Somewhere public you both like"
          placeholderTextColor={c.placeholder}
          maxLength={DATE_PLACE_MAX}
          returnKeyType="done"
          accessibilityLabel="Where"
          style={{
            height: 56,
            borderRadius: 16,
            borderCurve: 'continuous',
            backgroundColor: c.fill,
            paddingHorizontal: 18,
            fontSize: 19,
            fontWeight: '600',
            color: c.label,
          }}
        />
      </SheetRow>

      {/* What they'll get, as you type it. */}
      <Glass
        style={{
          borderRadius: 20,
          borderCurve: 'continuous',
          padding: space.md,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
        }}
      >
        <Pair otherPhoto={otherPhoto} size={30} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="800" numberOfLines={1}>
            {planWhen(start.toISOString())}
          </Text>
          <Text
            variant="footnote"
            color={trimmed ? 'secondaryLabel' : 'tertiaryLabel'}
            numberOfLines={1}
          >
            {trimmed || 'Where you’ll meet'}
          </Text>
        </View>
      </Glass>

      {error ? <Banner message={error} inline /> : null}
      {!ahead ? (
        <Text variant="footnote" color="secondaryLabel">
          Pick a time that’s still ahead.
        </Text>
      ) : null}

      <View style={{ gap: space.xs }}>
        <Button
          title={editing ? `Send the new plan to ${otherName}` : `Send plan to ${otherName}`}
          busy={busy}
          disabled={!ready}
          onPress={() => void send()}
        />
        {editing ? (
          <Button
            title="Cancel this plan"
            kind="plain"
            disabled={busy}
            onPress={() => void cancelPlan()}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

function DayPicker({
  now,
  value,
  onChange,
}: {
  now: Date;
  value: Date;
  onChange: (d: Date) => void;
}) {
  const c = useColors();
  const max = new Date(now.getTime() + DATE_PLAN_MAX_DAYS_AHEAD * DAY);
  if (Platform.OS === 'web') {
    const iso = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    return (
      <WebDateInput
        label="Day"
        wide
        value={iso}
        minimumDate={now}
        maximumDate={max}
        onChange={(s) => {
          const [y, m, d] = s.split('-').map(Number);
          onChange(new Date(y!, (m ?? 1) - 1, d ?? 1, 12));
        }}
      />
    );
  }
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={value}
        mode="date"
        display="inline"
        accentColor={c.tint}
        minimumDate={now}
        maximumDate={max}
        onChange={(_, d) => d && onChange(d)}
      />
    );
  }
  return (
    <Pressable
      onPress={() =>
        DateTimePickerAndroid.open({
          value,
          mode: 'date',
          minimumDate: now,
          maximumDate: max,
          onChange: (e, d) => e.type === 'set' && d && onChange(d),
        })
      }
      accessibilityRole="button"
      style={{
        height: 52,
        borderRadius: 16,
        backgroundColor: c.fill,
        paddingHorizontal: 18,
        justifyContent: 'center',
      }}
    >
      <Text variant="headline">{planDay(value.toISOString())}</Text>
    </Pressable>
  );
}

/* ─────────────────────────── Choosing a safety friend ─────────────────────────── */

/**
 * One friend for this plan. Your recommender (the coordinator who knows you both best) is
 * suggested first. The line above the button says exactly what they'll see.
 */
export function SafetyFriendSheet({
  plan,
  otherName,
  onClose,
  onShared,
}: {
  plan: DatePlanView | null;
  otherName: string;
  onClose: () => void;
  onShared: (next?: DatePlanView) => void;
}) {
  return (
    <BottomSheet visible={!!plan} onClose={onClose} glass>
      {plan ? (
        <FriendPicker key={plan.id} plan={plan} otherName={otherName} onShared={onShared} />
      ) : null}
    </BottomSheet>
  );
}

function FriendPicker({
  plan,
  otherName,
  onShared,
}: {
  plan: DatePlanView;
  otherName: string;
  onShared: (next?: DatePlanView) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [friends, setFriends] = useState<FriendView[] | null>(null);
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState<string | null>(plan.sharedWith?.userId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api<FriendView[]>('/circles/friends')
      .then(setFriends)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = (friends ?? []).filter((f) => f.userId !== plan.withUserId && (!q || f.name.toLowerCase().includes(q)));
    const suggested = all.filter((f) => f.how.includes('YOUR_RECOMMENDER'));
    const rest = all.filter((f) => !f.how.includes('YOUR_RECOMMENDER'));
    return { suggested, rest };
  }, [friends, query, plan.withUserId]);
  const chosen = friends?.find((f) => f.userId === pick) ?? null;
  const first = (n: string) => n.split(' ')[0]!;

  async function share() {
    if (!pick) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await api<DatePlanView>(`/date-plans/${plan.id}/share`, {
        method: 'POST',
        body: { friendId: pick },
      });
      haptic.success();
      onShared(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    setBusy(true);
    try {
      await api(`/date-plans/${plan.id}/share`, { method: 'DELETE' });
      onShared();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const row = (f: FriendView, i: number) => {
    const on = f.userId === pick;
    return (
      <Animated.View
        key={f.userId}
        entering={
          reduce ? undefined : FadeInDown.duration(DUR.base).delay(stagger(i)).easing(EASE_IN)
        }
      >
        <Pressable
          onPress={() => {
            haptic.tap();
            setPick(on ? null : f.userId);
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            minHeight: 60,
            paddingHorizontal: space.sm,
            borderRadius: 16,
            backgroundColor: on ? c.tintedFill : pressed ? c.fill : 'transparent',
          })}
        >
          <PersonPhoto userId={f.userId} style={{ width: 44, height: 44, borderRadius: 22 }} />
          <Text variant="headline" style={{ flex: 1 }} numberOfLines={1}>
            {f.name}
          </Text>
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              borderWidth: on ? 0 : 1.5,
              borderColor: c.tertiaryLabel,
              backgroundColor: on ? c.tint : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {on ? <Icon name="check" size={13} color={c.onTint} weight="bold" /> : null}
          </View>
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.xs }}>
        <Display variant="title">
          {'Who has your '}
          <Em>back?</Em>
        </Display>
        <Text variant="subheadline" color="secondaryLabel">
          One friend sees your plan and checks on you if you don’t check in.
        </Text>
      </View>
      <SearchField value={query} onChange={setQuery} placeholder="Search friends" />
      <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
        {friends === null ? null : (
          <View style={{ gap: 2 }}>
            {list.suggested.length ? (
              <Text
                variant="footnote"
                weight="700"
                color="secondaryLabel"
                style={{
                  paddingHorizontal: space.sm,
                  paddingTop: space.xs,
                  textTransform: 'uppercase',
                  letterSpacing: 0.6,
                }}
              >
                Suggested
              </Text>
            ) : null}
            {list.suggested.map((f, i) => row(f, i))}
            {list.suggested.length && list.rest.length ? (
              <View style={{ height: space.sm }} />
            ) : null}
            {list.rest.map((f, i) => row(f, i + list.suggested.length))}
            {!list.suggested.length && !list.rest.length ? (
              <Text variant="subheadline" color="secondaryLabel" style={{ padding: space.sm }}>
                {query ? 'Try another name.' : 'Add a friend first, then they can have your back.'}
              </Text>
            ) : null}
          </View>
        )}
      </ScrollView>
      {chosen ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.fast)}>
          <Text variant="footnote" color="secondaryLabel">
            {`${first(chosen.name)} sees ${otherName}, ${planWhen(plan.startsAt)}, ${plan.place}. Never your chat.`}
          </Text>
        </Animated.View>
      ) : null}
      {error ? <Banner message={error} inline /> : null}
      <View style={{ gap: space.xs }}>
        <Button
          title={chosen ? `Share with ${first(chosen.name)}` : 'Choose a friend'}
          disabled={!chosen || chosen.userId === plan.sharedWith?.userId}
          busy={busy}
          onPress={() => void share()}
        />
        {plan.sharedWith ? (
          <Button title="Stop sharing" kind="plain" disabled={busy} onPress={() => void stop()} />
        ) : null}
      </View>
    </View>
  );
}
