/** Live Activities are iOS only (live-activity.ios.ts). Elsewhere these do nothing. */
export function nativeShowPass(_circleId: string, _endsAtMs: number, _left: number): Promise<void> {
  return Promise.resolve();
}

export function nativeEndAll(): Promise<void> {
  return Promise.resolve();
}
