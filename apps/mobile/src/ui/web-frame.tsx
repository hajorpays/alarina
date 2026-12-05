import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { WEB_FRAME_WIDTH } from '@/lib/screen';
import { useColors, useIsDark } from '@/theme/use-theme';

// Phone-like scrolling: no scrollbars inside the app column, and no rubber-band of the whole page.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = [
    '* { scrollbar-width: none; -webkit-tap-highlight-color: transparent; }',
    '*::-webkit-scrollbar { display: none; }',
    'html, body { overscroll-behavior: none; }',
    // Sheets and dialogs open inside the phone column too, not across the whole window.
    `[aria-modal="true"] { max-width: ${WEB_FRAME_WIDTH}px !important; margin-left: auto !important; margin-right: auto !important; }`,
    // The app's own fields show focus; the browser's extra ring inside them is noise.
    'input:focus, textarea:focus { outline: none !important; }',
    // Photos are cards to swipe, not files to drag: the browser's image drag would cancel the swipe.
    'img { -webkit-user-drag: none; user-drag: none; -webkit-user-select: none; user-select: none; }',
  ].join('\n');
  document.head.appendChild(style);
}

/**
 * Web build: the app is the same phone app, so on a wide screen it sits in a centred,
 * phone-width column. On a phone's browser the column is simply the whole screen.
 */
export function WebFrame({ children }: { children: ReactNode }) {
  const c = useColors();
  const dark = useIsDark();
  if (Platform.OS !== 'web') return children;
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: dark ? '#050506' : '#E9E8EE' }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: WEB_FRAME_WIDTH,
          overflow: 'hidden',
          backgroundColor: c.background,
          boxShadow: dark ? '0 0 0 1px rgba(255,255,255,0.06)' : '0 0 60px rgba(20,20,40,0.10)',
        }}
      >
        {children}
      </View>
    </View>
  );
}
