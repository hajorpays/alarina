import type { AppConfig } from '../config/env';
import { BrevoApiEmailProvider } from './brevo-api.provider';
import { EmailDeliveryError } from './email-provider';

const config = (over: Partial<AppConfig['email']> = {}) =>
  ({
    email: {
      provider: 'brevo-api',
      smtp: { host: 'smtp-relay.brevo.com', port: 587, user: null, pass: null },
      fromAddress: 'myalarina@aysynclabs.com',
      fromName: 'MyAlárinà',
      apiKey: 'xkeysib-not-a-real-key-000000',
      logoUrl: null,
      ...over,
    },
  }) as AppConfig;
const html = '<td><img src="cid:logo@alarina" width="60" alt=""><div>MyAlárinà</div><p>Code</p></td>';
const message = { to: 'tola@gmail.com', subject: 'Your MyAlárinà code', text: 'Code', html, tag: 'sign-in' };

describe('BrevoApiEmailProvider', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    return { url, init, body: JSON.parse(init.body as string) as Record<string, unknown> };
  };

  it('posts to the Brevo API with the key, sender, recipient and tag', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ messageId: '<id@relay>' }), { status: 201 }));
    const res = await new BrevoApiEmailProvider(config()).send(message);
    expect(res).toEqual({ providerRef: '<id@relay>' });
    const { url, init, body } = sent();
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers['api-key']).toBe('xkeysib-not-a-real-key-000000');
    expect(body).toMatchObject({
      sender: { name: 'MyAlárinà', email: 'myalarina@aysynclabs.com' },
      to: [{ email: 'tola@gmail.com' }],
      subject: 'Your MyAlárinà code',
      textContent: 'Code',
      tags: ['sign-in'],
    });
  });

  it('leaves the inline logo out by default, keeping the wordmark', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));
    await new BrevoApiEmailProvider(config()).send(message);
    const h = sent().body.htmlContent as string;
    expect(h).not.toContain('<img');
    expect(h).not.toContain('cid:');
    expect(h).toContain('<div>MyAlárinà</div>');
  });

  it('points the logo at EMAIL_LOGO_URL when set', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));
    await new BrevoApiEmailProvider(config({ logoUrl: 'https://app.example.org/icons/apple-touch-icon.png' })).send(message);
    expect(sent().body.htmlContent).toContain('<img src="https://app.example.org/icons/apple-touch-icon.png" width="60"');
  });

  it('throws with the status when Brevo refuses, so nothing is marked sent', async () => {
    fetchMock.mockResolvedValue(new Response('{"code":"unauthorized"}', { status: 401 }));
    await expect(new BrevoApiEmailProvider(config()).send(message)).rejects.toMatchObject({ status: 401 });
  });

  it('throws when Brevo cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(new BrevoApiEmailProvider(config()).send(message)).rejects.toBeInstanceOf(EmailDeliveryError);
  });

  it('never contacts Brevo for reserved test domains or without a key', async () => {
    await expect(new BrevoApiEmailProvider(config()).send({ ...message, to: 'a@example.com' })).rejects.toBeInstanceOf(EmailDeliveryError);
    await expect(new BrevoApiEmailProvider(config({ apiKey: null })).send(message)).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
