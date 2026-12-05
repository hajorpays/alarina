import * as Font from 'expo-font';
import { Platform, Text } from 'react-native';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import regularWeight from 'expo-symbols/androidWeights/regular';
import { WEB_GLYPHS } from './icon-glyphs';

// Web build: load the icon font once for the whole app. (expo-symbols would start a font load for
// every icon on screen, which can lock up the browser.)
if (Platform.OS === 'web') void Font.loadAsync({ [regularWeight.name]: regularWeight.font }).catch(() => undefined);

/** One name per concept: an SF Symbol on iOS and the closest Material Symbol on Android. */
const ICONS = {
  home: ['house.fill', 'home'],
  introductions: ['person.2.fill', 'group'],
  messages: ['bubble.left.and.bubble.right.fill', 'forum'],
  profile: ['person.crop.circle.fill', 'account_circle'],
  plus: ['plus', 'add'],
  invite: ['paperplane.fill', 'send'],
  chevron: ['chevron.right', 'chevron_right'],
  back: ['chevron.left', 'chevron_left'],
  arrowRight: ['arrow.right', 'arrow_forward'],
  chevronDown: ['chevron.down', 'expand_more'],
  check: ['checkmark', 'check'],
  checkCircle: ['checkmark.circle.fill', 'check_circle'],
  lock: ['lock.fill', 'lock'],
  shield: ['checkmark.shield.fill', 'verified_user'],
  sparkles: ['sparkles', 'auto_awesome'],
  heart: ['heart.fill', 'favorite'],
  hand: ['hand.raised.fill', 'back_hand'],
  clock: ['clock.fill', 'schedule'],
  envelope: ['envelope.fill', 'mail'],
  device: ['iphone', 'smartphone'],
  faceId: ['faceid', 'face'],
  fingerprint: ['touchid', 'fingerprint'],
  doc: ['doc.text.fill', 'description'],
  globe: ['globe', 'public'],
  exit: ['rectangle.portrait.and.arrow.right', 'logout'],
  flag: ['flag.fill', 'flag'],
  block: ['nosign', 'block'],
  send: ['arrow.up', 'arrow_upward'],
  pencil: ['pencil', 'edit'],
  xmark: ['xmark.circle.fill', 'cancel'],
  wave: ['hand.wave.fill', 'waving_hand'],
  quote: ['quote.opening', 'format_quote'],
  eye: ['eye.fill', 'visibility'],
  eyeSlash: ['eye.slash.fill', 'visibility_off'],
  person: ['person.fill', 'person'],
  search: ['magnifyingglass', 'search'],
  info: ['info.circle', 'info'],
  bell: ['bell.fill', 'notifications'],
  calendar: ['calendar', 'calendar_month'],
  location: ['mappin.and.ellipse', 'location_on'],
  star: ['star.fill', 'star'],
  link: ['link', 'link'],
  share: ['square.and.arrow.up', 'share'],
  download: ['arrow.down.doc.fill', 'download'],
  trash: ['trash.fill', 'delete'],
  pause: ['pause.circle.fill', 'pause_circle'],
  play: ['play.circle.fill', 'play_circle'],
  arrows: ['arrow.triangle.branch', 'call_split'],
  personAdd: ['person.badge.plus', 'person_add'],
  gear: ['gearshape', 'settings'],
  leaf: ['leaf.fill', 'eco'],
  list: ['list.bullet', 'list'],
  grid: ['square.grid.2x2', 'grid_view'],
  minus: ['minus', 'remove'],
  key: ['key.fill', 'key'],
  close: ['xmark', 'close'],
  heartOutline: ['heart', 'favorite_border'],
  bolt: ['bolt.fill', 'bolt'],
  sun: ['sun.max.fill', 'light_mode'],
  moon: ['moon.fill', 'dark_mode'],
  autoMode: ['circle.lefthalf.filled', 'contrast'],
  people: ['person.3.fill', 'groups'],
  camera: ['camera.fill', 'photo_camera'],
  photo: ['photo.fill', 'image'],
  sliders: ['slider.horizontal.3', 'tune'],
  circleDashed: ['circle.dashed', 'radio_button_unchecked'],
  ticket: ['ticket.fill', 'confirmation_number'],
  crown: ['crown.fill', 'workspace_premium'],
  bubble: ['bubble.left.fill', 'chat_bubble'],
  more: ['ellipsis', 'more_horiz'],
  undo: ['arrow.uturn.backward', 'undo'],
  expand: ['arrow.up.left.and.arrow.down.right', 'open_in_full'],
  warning: ['exclamationmark.triangle.fill', 'warning'],
  offline: ['wifi.slash', 'wifi_off'],
  // Expressive two-tone symbols for feature lists and big choices.
  privateEye: ['eye.slash.fill', 'visibility_off'],
  vouched: ['person.crop.circle.badge.checkmark', 'how_to_reg'],
  secretLock: ['lock.shield.fill', 'shield_lock'],
  quoteBubble: ['quote.bubble.fill', 'chat'],
  bellBadge: ['bell.badge.fill', 'notifications_active'],
  clap: ['hands.clap.fill', 'celebration'],
  heartHand: ['hands.and.sparkles.fill', 'volunteer_activism'],
  heartFill: ['heart.fill', 'favorite'],
} as const satisfies Record<string, readonly [SFSymbol, AndroidSymbol]>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 20,
  color,
  weight = 'semibold',
  duo,
  bounce,
}: {
  name: IconName;
  size?: number;
  color: string;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  /** Apple's two-tone (hierarchical) rendering: one colour in layered strengths. */
  duo?: boolean;
  /** A single bounce when it appears (iOS). */
  bounce?: boolean;
}) {
  const [ios, android] = ICONS[name];
  if (Platform.OS === 'web') {
    const glyph = WEB_GLYPHS[android];
    return (
      <Text
        aria-hidden
        selectable={false}
        style={{ width: size, height: size, fontFamily: regularWeight.name, fontSize: size, lineHeight: size, color, textAlign: 'center', overflow: 'hidden' }}
      >
        {glyph ? String.fromCharCode(glyph) : ''}
      </Text>
    );
  }
  return (
    <SymbolView
      name={{ ios, android, web: android }}
      size={size}
      tintColor={color}
      type={duo ? 'hierarchical' : 'monochrome'}
      animationSpec={bounce && Platform.OS === 'ios' ? { effect: { type: 'bounce', direction: 'up' }, repeatCount: 1 } : undefined}
      // Android Material weights ship as separate fonts; the default weight is used there.
      weight={Platform.OS === 'ios' ? weight : undefined}
      style={{ width: size, height: size }}
      accessible={false}
    />
  );
}

export { ICONS };
