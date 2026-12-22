/** The home-screen widget is iOS only (widget.ios.ts). Elsewhere these do nothing. */
export interface WidgetSnapshot {
  signedIn: boolean;
  fresh: number;
  unread: number;
  open: boolean;
}

export function writeWidget(_snapshot: WidgetSnapshot): void {}

export function writeWidgetWords(_texts: string[]): void {}
