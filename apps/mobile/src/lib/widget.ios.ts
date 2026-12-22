import { ExtensionStorage } from '@bacons/apple-targets';
import type { WidgetSnapshot } from './widget';

export type { WidgetSnapshot } from './widget';

/**
 * Shares a tiny snapshot with the home-screen widget (ADR 0035) through the App Group, then asks
 * iOS to redraw it. Counts only: never names, photos or anything about a match. In Expo Go (no
 * widget, no native module) the library quietly does nothing.
 */
const storage = new ExtensionStorage('group.ng.alarina.app');

export function writeWidget(snapshot: WidgetSnapshot): void {
  try {
    storage.set('snapshot', JSON.stringify(snapshot));
    ExtensionStorage.reloadWidget();
  } catch {
    // The widget is a nicety; never let it break the app.
  }
}

/**
 * The words for the Word for the day widget (ADR 0072): the widget picks the day's word itself, so
 * it changes every morning without the app. An empty list (signed out) shows a generic line.
 */
export function writeWidgetWords(texts: string[]): void {
  try {
    storage.set('words', JSON.stringify(texts.map((text) => ({ text }))));
    ExtensionStorage.reloadWidget();
  } catch {
    // A nicety only.
  }
}
