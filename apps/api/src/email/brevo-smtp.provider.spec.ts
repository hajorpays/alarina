import nodemailer from 'nodemailer';
import type { AppConfig } from '../config/env';
import { BrevoSmtpEmailProvider } from './brevo-smtp.provider';
import { EmailDeliveryError } from './email-provider';

jest.mock('nodemailer', () => ({ __esModule: true, default: { createTransport: jest.fn() } }));

const sendMail = jest.fn();
const createTransport = nodemailer.createTransport as unknown as jest.Mock;
const config = (over: Partial<AppConfig['email']> = {}) =>
  ({
    email: {
      provider: 'brevo',
      smtp: { host: 'smtp-relay.brevo.com', port: 587, user: 'login@smtp-brevo.com', pass: 'not-a-real-key' },
      fromAddress: 'myalarina@aysynclabs.com',
      fromName: 'MyAlárinà',
      ...over,
    },
  }) as AppConfig;
const message = { to: 'tola@gmail.com', subject: 'Your MyAlárinà code', text: 'Code', html: '<img src="cid:logo@alarina"><p>Code</p>', tag: 'sign-in' };

describe('BrevoSmtpEmailProvider', () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockReset().mockReturnValue({ sendMail, close: jest.fn() });
  });

  it('sends through the Brevo relay with STARTTLS, from the configured sender', async () => {
    sendMail.mockResolvedValue({ messageId: '<abc@smtp-relay.brevo.com>' });
    const res = await new BrevoSmtpEmailProvider(config()).send(message);
    expect(res).toEqual({ providerRef: '<abc@smtp-relay.brevo.com>' });
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true, auth: { user: 'login@smtp-brevo.com', pass: 'not-a-real-key' } }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: { name: 'MyAlárinà', address: 'myalarina@aysynclabs.com' }, to: 'tola@gmail.com', headers: { 'X-Mailin-Tag': 'sign-in' } }),
    );
  });

  it('attaches the logo inline when the layout uses it', async () => {
    sendMail.mockResolvedValue({ messageId: 'x' });
    await new BrevoSmtpEmailProvider(config()).send(message);
    const sent = sendMail.mock.calls[0][0] as { attachments: { cid: string; contentDisposition: string; content: Buffer }[] };
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0]).toMatchObject({ cid: 'logo@alarina', contentDisposition: 'inline' });
    expect(sent.attachments[0]?.content.subarray(1, 4).toString()).toBe('PNG');
  });

  it('reuses one transport across sends', async () => {
    sendMail.mockResolvedValue({ messageId: 'x' });
    const p = new BrevoSmtpEmailProvider(config());
    await p.send(message);
    await p.send(message);
    expect(createTransport).toHaveBeenCalledTimes(1);
  });

  it('throws with the SMTP code when Brevo refuses, so nothing is marked sent', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('550 rejected'), { responseCode: 550 }));
    await expect(new BrevoSmtpEmailProvider(config()).send(message)).rejects.toMatchObject({ name: 'EmailDeliveryError', status: 550 });
  });

  it('never hands reserved test domains to Brevo', async () => {
    const p = new BrevoSmtpEmailProvider(config());
    for (const to of ['ada@example.com', 'ada@seed.invalid', 'ada@app.alarina.test', 'ada@mail.example.org']) {
      await expect(p.send({ ...message, to })).rejects.toMatchObject({ status: 550 });
    }
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('refuses to send without a login or sender', async () => {
    await expect(new BrevoSmtpEmailProvider(config({ smtp: { host: 'h', port: 587, user: null, pass: null } })).send(message)).rejects.toBeInstanceOf(EmailDeliveryError);
    await expect(new BrevoSmtpEmailProvider(config({ fromAddress: null })).send(message)).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(sendMail).not.toHaveBeenCalled();
  });
});
