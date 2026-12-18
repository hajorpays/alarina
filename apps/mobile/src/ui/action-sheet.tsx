import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, Keyframe, SlideInDown, SlideOutDown, useReducedMotion, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { Glass } from './kit';
import { haptic, Text } from './primitives';

/**
 * Every confirmation, choice and short question in the app. A list of choices (a … menu, a pick
 * of options) is a glass menu that grows out of the spot you tapped, as the system menus do; a
 * confirmation is a sheet that slides up from the bottom (never a dialog in the middle of the
 * screen). One host at the root draws whichever is open. Tap outside or the back button to close.
 */
export interface SheetAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** Defaults to one picked from the label. */
  icon?: IconName;
  /** The current choice: ticked, and tapping it just closes the sheet. */
  selected?: boolean;
  /**
   * Opens a system screen (camera, photo library, the share sheet). Waits until this sheet has
   * fully closed first: iOS crashes if one of those opens on top of a sheet that's still closing.
   */
  system?: boolean;
}

export interface AskButton {
  text: string;
  style?: 'cancel' | 'destructive' | 'default';
  onPress?: () => void;
  icon?: IconName;
  selected?: boolean;
  system?: boolean;
}

/** A fitting icon for a menu row, from its words, so every list in the app reads the same. */
const ICON_WORDS: [RegExp, IconName][] = [
  [/report/i, 'flag'],
  [/block/i, 'block'],
  [/unarchive/i, 'unarchive'],
  [/archive/i, 'archive'],
  [/delete|clear|remove photo/i, 'trash'],
  [/leave|sign out|log out/i, 'exit'],
  [/remove from favourites/i, 'heartOutline'],
  [/favourite/i, 'heart'],
  [/starred|star/i, 'star'],
  [/select/i, 'selectCircle'],
  [/disappearing|timer/i, 'timer'],
  [/take|camera/i, 'camera'],
  [/video/i, 'video'],
  [/photo|library|picture/i, 'photo'],
  [/copy/i, 'copy'],
  [/reply/i, 'reply'],
  [/share|link/i, 'share'],
  [/edit|rename|change/i, 'pencil'],
  [/message|chat/i, 'bubble'],
  [/invite|add|let .* in|bring/i, 'personAdd'],
  [/remove|unfriend/i, 'minus'],
  [/help|support/i, 'info'],
  [/pause|stop/i, 'pause'],
  [/view|see|open/i, 'eye'],
];
/**
 * Every sheet uses outline icons, one clean style: a filled icon passed in (or picked from the
 * words) is swapped for its outline version here.
 */
const OUTLINE: Partial<Record<IconName, IconName>> = {
  flag: 'flagLine',
  trash: 'trashLine',
  heart: 'heartLine',
  heartFill: 'heartLine',
  star: 'starOutline',
  bubble: 'bubbleLine',
  messages: 'chatsOutline',
  person: 'personLine',
  profile: 'profileLine',
  people: 'peopleLine',
  eye: 'eyeLine',
  eyeSlash: 'eyeSlashLine',
  privateEye: 'eyeSlashLine',
  camera: 'cameraLine',
  video: 'videoLine',
  photo: 'photoLine',
  pause: 'pauseLine',
  play: 'playLine',
  unarchive: 'unarchiveLine',
  xmark: 'xmarkLine',
  bell: 'bellLine',
  bellBadge: 'bellLine',
  clock: 'clockLine',
  envelope: 'envelopeLine',
  reply: 'replyLine',
  mic: 'micLine',
  key: 'keyLine',
  minusCircle: 'minusCircleLine',
  shield: 'shieldLine',
  lock: 'lockLine',
  secretLock: 'lockShieldLine',
  sparkles: 'sparklesLine',
  ticket: 'ticketOutline',
  leaf: 'leafLine',
  quoteBubble: 'quoteLine',
  checkCircle: 'selectCircle',
  helpFill: 'helpLine',
  installFill: 'installLine',
  personAddFill: 'personAdd',
  sliders: 'slidersLine',
};

function iconFor(b: AskButton): IconName | null {
  const icon = b.icon ?? ICON_WORDS.find(([re]) => re.test(b.text))?.[1] ?? null;
  return icon ? (OUTLINE[icon] ?? icon) : null;
}

/** Where the last tap landed (recorded at the app's root), so a menu can grow from there. */
let lastTouch: { x: number; y: number; at: number } | null = null;
export function noteTouch(x: number, y: number) {
  // Some platforms report a touch with no position; keep the last good one.
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return;
  lastTouch = { x, y, at: Date.now() };
}
const anchorNow = () => (lastTouch && Date.now() - lastTouch.at < 2000 ? { x: lastTouch.x, y: lastTouch.y } : undefined);

interface Sheet {
  title: string;
  /** A list of choices: shown as a glass menu growing from this point. */
  anchor?: { x: number; y: number };
  menu?: boolean;
  message?: string;
  buttons: AskButton[];
  /** A confirmation: the main button is filled; a list of choices is not. */
  confirm?: boolean;
  /** A few short facts under the title, each with an outline icon (instead of a long message). */
  points?: { icon: IconName; text: string }[];
}

let current: Sheet | null = null;
const listeners = new Set<(s: Sheet | null) => void>();
function show(sheet: Sheet | null) {
  current = sheet;
  listeners.forEach((l) => l(sheet));
}

/** A list of choices. */
export function showActionSheet(title: string, message: string | undefined, actions: SheetAction[]) {
  show({
    title,
    message,
    menu: true,
    anchor: anchorNow(),
    buttons: [
      ...actions.map((a) => ({ text: a.label, onPress: a.selected ? undefined : a.onPress, icon: a.icon, selected: a.selected, system: a.system, style: a.destructive ? ('destructive' as const) : ('default' as const) })),
      { text: 'Cancel', style: 'cancel' as const },
    ],
  });
}

/** "Are you sure?" before something that's hard to undo. */
export function confirm(title: string, message: string, confirmLabel: string, onConfirm: () => void, destructive = true) {
  show({
    title,
    message,
    confirm: true,
    buttons: [
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
      { text: 'Cancel', style: 'cancel' },
    ],
  });
}

/** A confirmation that explains itself in a few short points rather than a paragraph. */
export function confirmPoints(title: string, points: { icon: IconName; text: string }[], confirmLabel: string, onConfirm: () => void, cancelLabel = 'Cancel') {
  show({
    title,
    points,
    confirm: true,
    buttons: [
      { text: confirmLabel, style: 'default', onPress: onConfirm },
      { text: cancelLabel, style: 'cancel' },
    ],
  });
}

/** A short question with a few answers. */
export function ask(title: string, message: string | undefined, buttons: AskButton[]) {
  const confirm = buttons.filter((b) => b.style !== 'cancel').length === 1;
  show({ title, message, buttons, confirm, menu: !confirm, anchor: confirm ? undefined : anchorNow() });
}

/**
 * A full-screen layer (an iOS modal) hides the app's own menu host, and iOS won't stack one modal
 * on another. A layer that opens menus wraps itself in <MenuLayer>; while it is open, menus and
 * sheets are drawn inside it instead.
 */
const layers: symbol[] = [];

const EXIT_MS = 220;
const HANDOFF_MS = 150;

export function ActionSheetHost({ inline = false }: { inline?: boolean } = {}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [sheet, setSheet] = useState<Sheet | null>(current);
  const [visible, setVisible] = useState(!!current);
  // Menu or sheet: kept while it animates away after a pick.
  const [asMenu, setAsMenu] = useState(!!current?.menu);
  const [id] = useState(() => Symbol('menu-layer'));
  useEffect(() => {
    if (!inline) return;
    layers.push(id);
    return () => {
      const i = layers.indexOf(id);
      if (i >= 0) layers.splice(i, 1);
    };
  }, [inline, id]);

  useEffect(() => {
    const on = (s: Sheet | null) => {
      // Only the topmost host draws: the newest open layer, or the app's own when none is open.
      const mine = inline ? layers[layers.length - 1] === id : layers.length === 0;
      if (s && !mine) return;
      if (s) {
        setAsMenu(!!s.menu);
        setSheet(s);
        setVisible(true);
        haptic.tap();
      } else {
        setSheet(null);
        // Keep the modal up while the sheet slides away, and a little longer: if a button opens
        // another sheet straight after, the modal never closes and reopens (iOS can get stuck
        // presenting a modal while one is still being dismissed).
        setTimeout(() => setVisible(!!current), reduce ? HANDOFF_MS : EXIT_MS + HANDOFF_MS);
      }
    };
    listeners.add(on);
    return () => void listeners.delete(on);
  }, [reduce, inline, id]);

  useEffect(() => {
    if (!sheet || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      show(null);
      return true;
    });
    return () => sub.remove();
  }, [sheet]);

  const pick = (b: AskButton) => {
    show(null);
    // Let this sheet close before the next one (or a navigation) opens. A system screen (camera,
    // photos, share) waits until the sheet's modal is completely gone, or iOS tears it down too.
    if (b.onPress) setTimeout(b.onPress, b.system ? EXIT_MS + HANDOFF_MS + 180 : reduce ? 0 : EXIT_MS + 30);
  };

  const actions = sheet?.buttons.filter((b) => b.style !== 'cancel') ?? [];
  const cancel = sheet?.buttons.find((b) => b.style === 'cancel');
  const filled = !!sheet?.confirm;

  const Wrap = inline ? InlineLayer : Modal;
  if (asMenu) {
    return (
      <Wrap visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => show(null)}>
        <Pressable accessibilityLabel="Close" onPress={() => show(null)} style={StyleSheet.absoluteFill} />
        {sheet ? <GlassMenu sheet={sheet} actions={actions} onPick={pick} /> : null}
      </Wrap>
    );
  }
  return (
    <Wrap visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => show(null)}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        {sheet ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} exiting={reduce ? undefined : FadeOut.duration(EXIT_MS)} style={StyleSheet.absoluteFill}>
            <Pressable accessibilityLabel="Close" onPress={() => show(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
          </Animated.View>
        ) : null}
        {sheet ? (
          <Animated.View
            entering={reduce ? undefined : SlideInDown.duration(240).easing(Easing.out(Easing.cubic))}
            exiting={reduce ? undefined : SlideOutDown.duration(EXIT_MS)}
            accessibilityViewIsModal
            style={{
              alignSelf: 'center',
              width: '100%',
              maxWidth: 520,
              paddingTop: 10,
              paddingHorizontal: space.lg,
              paddingBottom: Math.max(insets.bottom, space.md) + space.sm,
              gap: space.md,
              borderTopLeftRadius: radius.hero,
              borderTopRightRadius: radius.hero,
              borderCurve: 'continuous',
              backgroundColor: c.background,
            }}
          >
            <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: c.fillStrong }} />
            <View style={{ gap: 6, paddingHorizontal: space.xs }}>
              <Text accessibilityRole="header" weight="800" style={{ fontSize: 21, lineHeight: 26, fontFamily: rounded, letterSpacing: -0.2 }}>
                {sheet.title}
              </Text>
              {sheet.message ? (
                <Text variant="subheadline" color="secondaryLabel">
                  {sheet.message}
                </Text>
              ) : null}
            </View>
            {sheet.points?.length ? (
              <View style={{ gap: space.md, paddingHorizontal: space.xs, paddingVertical: space.xs }}>
                {sheet.points.map((pt) => (
                  <View key={pt.text} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
                    <View style={{ width: 24, alignItems: 'center', paddingTop: 1 }}>
                      <Icon name={OUTLINE[pt.icon] ?? pt.icon} size={19} color={c.label} weight="regular" />
                    </View>
                    <Text variant="body" style={{ flex: 1, lineHeight: 22 }}>
                      {pt.text}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {filled ? (
              <View style={{ gap: space.sm }}>
                {actions.map((b, i) => {
                  const danger = b.style === 'destructive';
                  const main = i === 0;
                  const bg = main ? (danger ? c.red : c.tint) : c.surface;
                  const fg = main ? '#FFFFFF' : danger ? c.red : c.label;
                  return (
                    <Pressable
                      key={b.text}
                      onPress={() => pick(b)}
                      accessibilityRole="button"
                      style={({ pressed }) => ({ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, backgroundColor: pressed && !main ? c.surfacePressed : bg, opacity: pressed && main ? 0.85 : 1 })}
                    >
                      <Text variant="headline" weight="700" numberOfLines={1} style={{ color: fg }}>
                        {b.text}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              // A list of choices: one grouped card of rows, the risky ones in their own card below.
              <View style={{ gap: space.md }}>
                {[actions.filter((b) => b.style !== 'destructive'), actions.filter((b) => b.style === 'destructive')]
                  .filter((g) => g.length)
                  .map((group, gi) => (
                    <View key={gi} style={{ borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
                      {group.map((b, i) => (
                        <Row key={b.text} b={b} first={i === 0} onPress={() => pick(b)} />
                      ))}
                    </View>
                  ))}
              </View>
            )}
            {cancel ? (
              <Pressable
                onPress={() => pick(cancel)}
                accessibilityRole="button"
                style={({ pressed }) => ({ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? 'transparent' : pressed ? c.surfacePressed : c.fill })}
              >
                <Text variant="headline" weight="700" color={filled ? 'secondaryLabel' : 'label'}>
                  {cancel.text}
                </Text>
              </Pressable>
            ) : null}
          </Animated.View>
        ) : null}
      </View>
    </Wrap>
  );
}

/** One row of a menu: an icon in a soft disc, the label, and a value on the right if it has one ("Disappearing Messages: Off"). */
function Row({ b, first, onPress }: { b: AskButton; first: boolean; onPress: () => void }) {
  const c = useColors();
  const danger = b.style === 'destructive';
  const icon = iconFor(b);
  const at = b.text.indexOf(': ');
  const label = at > 0 ? b.text.slice(0, at) : b.text;
  const value = at > 0 ? b.text.slice(at + 2) : null;
  const fg = danger ? c.red : c.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={b.text}
      accessibilityState={b.selected ? { selected: true } : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 58, paddingHorizontal: space.md, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
    >
      {/* A bare outline symbol, like every list row in the app: never on a coloured disc. */}
      <View style={{ width: 28, alignItems: 'center' }}>
        {icon ? <Icon name={icon} size={20} color={danger ? c.red : b.selected ? c.tint : c.label} weight="regular" /> : null}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: space.sm, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <Text variant="body" weight="600" numberOfLines={2} style={{ flex: 1, color: fg }}>
          {label}
        </Text>
        {value ? (
          <Text variant="subheadline" color="secondaryLabel" numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {b.selected ? <Icon name="check" size={16} color={c.tint} weight="bold" /> : null}
      </View>
    </Pressable>
  );
}

/** Stands in for a Modal inside a layer that is already one: the same props, drawn in place. */
function InlineLayer({ visible, children }: { visible: boolean; children: ReactNode } & Record<string, unknown>) {
  if (!visible) return null;
  return <View style={StyleSheet.absoluteFill}>{children}</View>;
}

/**
 * Wrap a full-screen layer (an iOS modal) that opens menus: taps inside it are remembered so a
 * menu grows from the right spot, and menus and sheets are drawn inside it.
 */
export function MenuLayer({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1 }} onTouchStart={(e) => noteTouch(e.nativeEvent.pageX, e.nativeEvent.pageY)}>
      {children}
      <ActionSheetHost inline />
    </View>
  );
}

const MENU_W = 264;
const MARGIN = 12;

const GROW = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.35 }] },
  60: { opacity: 1, transform: [{ scale: 1.02 }], easing: Easing.out(Easing.cubic) },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.inOut(Easing.quad) },
}).duration(280);
const SHRINK = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 0.6 }], easing: Easing.in(Easing.quad) },
}).duration(170);

/**
 * A list of choices as a glass menu, growing out of the spot that was tapped (the … button), with
 * a quick spring, like the system's own menus. Rows: a bare outline icon, the label, a value or a
 * tick on the right. Risky ones (red) sit below a divider. No dark layer behind it.
 */
function GlassMenu({ sheet, actions, onPick }: { sheet: Sheet; actions: AskButton[]; onPick: (b: AskButton) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width: W, height: H } = useWindowDimensions();
  const at = sheet.anchor ?? { x: W - MARGIN, y: H - insets.bottom - 40 };
  const right = at.x > W / 2;
  const below = at.y < H * 0.55;
  const width = Math.min(MENU_W, W - MARGIN * 2);
  const left = Math.max(MARGIN, Math.min(W - width - MARGIN, right ? at.x - width + 22 : at.x - 22));
  const top = below ? Math.max(insets.top + 8, at.y + 14) : undefined;
  const bottom = below ? undefined : Math.max(insets.bottom + 8, H - at.y + 14);
  const maxHeight = below ? H - (top ?? 0) - insets.bottom - 16 : H - (bottom ?? 0) - insets.top - 16;
  const origin = `${right ? 'right' : 'left'} ${below ? 'top' : 'bottom'}`;
  const plain = actions.filter((b) => b.style !== 'destructive');
  const risky = actions.filter((b) => b.style === 'destructive');

  return (
    <Animated.View
      entering={reduce ? FadeIn.duration(120) : GROW}
      exiting={reduce ? FadeOut.duration(120) : SHRINK}
      accessibilityViewIsModal
      style={{ position: 'absolute', left, top, bottom, width, maxHeight, transformOrigin: origin, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 12, borderRadius: 26 }}
    >
      <Glass style={{ borderRadius: 26, borderCurve: 'continuous' }}>
        <ScrollView bounces={false} style={{ maxHeight }} contentContainerStyle={{ paddingVertical: 6 }}>
          {sheet.title ? (
            <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 4 }}>
              <Text variant="footnote" weight="600" color="secondaryLabel" numberOfLines={2}>
                {sheet.title}
              </Text>
              {sheet.message ? (
                <Text variant="caption1" color="tertiaryLabel" numberOfLines={3} style={{ marginTop: 2 }}>
                  {sheet.message}
                </Text>
              ) : null}
            </View>
          ) : null}
          {plain.map((b) => (
            <MenuRow key={b.text} b={b} onPress={() => onPick(b)} />
          ))}
          {plain.length && risky.length ? <View style={{ height: 6, marginVertical: 4, backgroundColor: c.fill }} /> : null}
          {risky.map((b) => (
            <MenuRow key={b.text} b={b} onPress={() => onPick(b)} />
          ))}
        </ScrollView>
      </Glass>
    </Animated.View>
  );
}

function MenuRow({ b, onPress }: { b: AskButton; onPress: () => void }) {
  const c = useColors();
  const danger = b.style === 'destructive';
  const icon = iconFor(b);
  const at = b.text.indexOf(': ');
  const label = at > 0 ? b.text.slice(0, at) : b.text;
  const value = at > 0 ? b.text.slice(at + 2) : null;
  const fg = danger ? c.red : c.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={b.text}
      accessibilityState={b.selected ? { selected: true } : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 12, marginHorizontal: 6, borderRadius: 16, backgroundColor: pressed ? c.fill : 'transparent' })}
    >
      <View style={{ width: 22, alignItems: 'center' }}>{icon ? <Icon name={icon} size={18} color={fg} weight="regular" /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="500" numberOfLines={2} style={{ color: fg }}>
          {label}
        </Text>
        {value ? (
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {value}
          </Text>
        ) : null}
      </View>
      {b.selected ? <Icon name="check" size={15} color={c.tint} weight="bold" /> : null}
    </Pressable>
  );
}
