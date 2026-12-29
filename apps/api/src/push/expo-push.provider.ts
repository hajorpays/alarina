import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PushDeliveryError, type PushMessage, type PushProvider, type PushSendResult, type PushTarget } from './push-provider';

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100;

interface ExpoTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/**
 * Expo's push service (ADR 0026), which relays to APNs and FCM. It sees only the device token
 * and the generic text below; no user id, name or data payload is sent.
 */
@Injectable()
export class ExpoPushProvider implements PushProvider {
  readonly name = 'expo';
  private readonly logger = new Logger(ExpoPushProvider.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async send(targets: PushTarget[], message: PushMessage): Promise<PushSendResult> {
    const result: PushSendResult = { delivered: [], invalid: [] };
    for (let i = 0; i < targets.length; i += CHUNK) {
      const chunk = targets.slice(i, i + CHUNK);
      let res: Response;
      try {
        res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(this.config.push.expoAccessToken
              ? { Authorization: `Bearer ${this.config.push.expoAccessToken}` }
              : {}),
          },
          body: JSON.stringify(
            chunk.map((t) => ({
              to: t.token,
              title: message.title,
              body: message.body,
              sound: 'default',
              priority: 'high',
              // Android channel created by the app with private lock-screen visibility.
              channelId: 'updates',
              // Nothing identifying in the payload; the app fetches details after sign-in.
              ...(message.url ? { data: { url: message.url } } : {}),
              ...(message.category ? { categoryId: message.category } : {}),
            })),
          ),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new PushDeliveryError(this.name);
      }
      if (!res.ok) {
        this.logger.warn({ status: res.status }, 'Expo push rejected the request');
        throw new PushDeliveryError(this.name);
      }
      const body = (await res.json().catch(() => ({}))) as { data?: ExpoTicket[] };
      (body.data ?? []).forEach((ticket, idx) => {
        const target = chunk[idx];
        if (!target) return;
        if (ticket.status === 'ok') result.delivered.push(target.deviceId);
        else if (ticket.details?.error === 'DeviceNotRegistered') result.invalid.push(target.deviceId);
      });
    }
    return result;
  }
}
