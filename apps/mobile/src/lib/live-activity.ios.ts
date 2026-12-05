import { requireOptionalNativeModule } from 'expo';

interface Native {
  isSupported(): boolean;
  showPass(circleId: string, endsAtMs: number, left: number): Promise<void>;
  endAll(): Promise<void>;
}

// Missing in Expo Go and older builds: then these quietly do nothing.
const native = requireOptionalNativeModule<Native>('AlarinaLiveActivity');

export function nativeShowPass(circleId: string, endsAtMs: number, left: number): Promise<void> {
  if (!native?.isSupported()) return Promise.resolve();
  return native.showPass(circleId, endsAtMs, left);
}

export function nativeEndAll(): Promise<void> {
  return native ? native.endAll() : Promise.resolve();
}
