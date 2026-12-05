'use client';

import { useEffect, useState } from 'react';
import type { ContactChannels } from '@alarina/shared';
import { api } from './api';

/** Email only until the API says otherwise, so SMS options never flash on screen (ADR 0024). */
const EMAIL_ONLY: ContactChannels = { email: true, sms: false, google: false, apple: false };
let cached: Promise<ContactChannels> | undefined;

/** Which contact channels the API has switched on. Fetched once per page load. */
export function useContactChannels(): ContactChannels {
  const [channels, setChannels] = useState<ContactChannels>(EMAIL_ONLY);
  useEffect(() => {
    let live = true;
    cached ??= api<ContactChannels>('/auth/channels').catch(() => {
      cached = undefined; // try again next time
      return EMAIL_ONLY;
    });
    void cached.then((c) => live && setChannels(c));
    return () => {
      live = false;
    };
  }, []);
  return channels;
}
