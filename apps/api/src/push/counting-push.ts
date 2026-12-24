import type { FailureLogService } from '../observability/failure-log.service';
import type { PushProvider } from './push-provider';

/** Wraps the push provider so every failed send is counted (ADR 0076). Behaviour is unchanged. */
export function countingPush(provider: PushProvider, failures: FailureLogService): PushProvider {
  return {
    name: provider.name,
    async send(targets, message) {
      try {
        return await provider.send(targets, message);
      } catch (err) {
        failures.record('push', provider.name, err instanceof Error ? err.name : 'Error');
        throw err;
      }
    },
  };
}
