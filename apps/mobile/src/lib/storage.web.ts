/**
 * Web build: small, non-secret preferences in localStorage. The session itself is an httpOnly
 * cookie that JavaScript never sees (ADR 0011), so nothing sensitive is kept here.
 */
function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const prefs = {
  get: async (key: string) => store()?.getItem(key) ?? null,
  set: async (key: string, value: string) => store()?.setItem(key, value),
  remove: async (key: string) => store()?.removeItem(key),
};
