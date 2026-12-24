import type { FailureLogService } from '../observability/failure-log.service';
import { EmailDeliveryError, type EmailProvider } from './email-provider';

/** Wraps the email provider so every failed send is counted (ADR 0076). Behaviour is unchanged. */
export function countingEmail(provider: EmailProvider, failures: FailureLogService): EmailProvider {
  return {
    name: provider.name,
    verify: provider.verify ? () => provider.verify!() : undefined,
    async send(message) {
      try {
        return await provider.send(message);
      } catch (err) {
        const type = err instanceof EmailDeliveryError ? `code ${err.status ?? 'none'}` : err instanceof Error ? err.name : 'Error';
        failures.record('email', provider.name, type);
        throw err;
      }
    },
  };
}
