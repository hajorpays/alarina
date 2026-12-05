import * as SecureStore from 'expo-secure-store';

/**
 * Small device preferences (appearance, Discover's "Later" ids, hints). On the phone they live in
 * the encrypted keychain/keystore; the web build uses `storage.web.ts`. Never for secrets on web.
 */
export const prefs = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
