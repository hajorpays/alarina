import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { haptic } from '@/ui/primitives';
import { errorMessage } from './api';

const MIN_REFRESH_MS = 700;

/** Loads data when a screen gains focus, with pull-to-refresh state. */
export function useLoad<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    // A pull to reload stays visible long enough to feel it happen, even on a fast network.
    const shown = manual ? new Promise((r) => setTimeout(r, MIN_REFRESH_MS)) : null;
    try {
      const next = await fetcherRef.current();
      await shown;
      setData(next);
      setError(undefined);
      if (manual) haptic.success();
    } catch (e) {
      await shown;
      setError(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return { data, setData, error, setError, refreshing, reload: load, refresh: () => void load(true) };
}
