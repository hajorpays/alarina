import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { AppleTokensService } from './apple-tokens.service';

describe('Sign in with Apple token revocation', () => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const rows = new Map<string, string>();
  const prisma = {
    appleToken: {
      upsert: jest.fn(({ create }: { create: { subHash: string; refreshEncrypted: string } }) => rows.set(create.subHash, create.refreshEncrypted)),
      findUnique: jest.fn(({ where }: { where: { subHash: string } }) => (rows.has(where.subHash) ? { subHash: where.subHash, refreshEncrypted: rows.get(where.subHash) } : null)),
      deleteMany: jest.fn(({ where }: { where: { subHash: string } }) => rows.delete(where.subHash)),
    },
  };
  const crypto = { encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => v.slice(4) };
  const config = { apple: { mode: 'apple', audiences: ['ng.alarina.app'], teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem } };
  const svc = new AppleTokensService(config as never, prisma as never, crypto as never);

  afterEach(() => jest.restoreAllMocks());

  it('exchanges the code with a signed client secret, then revokes on deletion', async () => {
    const calls: { url: string; form: URLSearchParams }[] = [];
    jest.spyOn(global, 'fetch').mockImplementation((url, init) => {
      calls.push({ url: url as string, form: init!.body as URLSearchParams });
      return Promise.resolve(new Response(JSON.stringify({ refresh_token: 'r-token' }), { status: 200 }));
    });
    await svc.store('sub-hash', 'code-1');
    expect(rows.get('sub-hash')).toBe('enc:r-token');
    expect(calls[0]!.url).toBe('https://appleid.apple.com/auth/token');
    expect(calls[0]!.form.get('code')).toBe('code-1');

    // The client secret is an ES256 JWT our key verifies, for our team and app.
    const [h, p, s] = calls[0]!.form.get('client_secret')!.split('.');
    expect(verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey(pem), dsaEncoding: 'ieee-p1363' }, Buffer.from(s!, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(p!, 'base64url').toString())).toMatchObject({ iss: 'TEAM123456', sub: 'ng.alarina.app', aud: 'https://appleid.apple.com' });
    expect(JSON.parse(Buffer.from(h!, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'KEY1234567' });

    await svc.revoke('sub-hash');
    expect(calls[1]!.url).toBe('https://appleid.apple.com/auth/revoke');
    expect(calls[1]!.form.get('token')).toBe('r-token');
    expect(calls[1]!.form.get('token_type_hint')).toBe('refresh_token');
    expect(rows.has('sub-hash')).toBe(false);
  });

  it('a failure at Apple never throws', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network'));
    await expect(svc.store('x', 'code')).resolves.toBeUndefined();
    rows.set('y', 'enc:t');
    await expect(svc.revoke('y')).resolves.toBeUndefined();
    expect(rows.has('y')).toBe(false);
  });
});
