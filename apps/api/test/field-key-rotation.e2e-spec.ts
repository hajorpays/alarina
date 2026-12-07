import { randomBytes } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../src/config/env';
import { CryptoService } from '../src/crypto/crypto.service';
import { encryptedColumns, rotateFieldKeys } from '../src/crypto/rotate-field-keys';
import { api, createTestApp, onboard, resetDb, signInNamed, type TestContext } from './helpers';

/** Field-key rotation (ADR 0050): everything moves to the new key and still reads back. */
describe('Field encryption key rotation', () => {
  let ctx: TestContext;
  jest.setTimeout(120_000);

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  it('finds every encrypted column from the schema', () => {
    const cols = encryptedColumns().map((c) => `${c.table}.${c.column}`);
    for (const c of ['users.email_encrypted', 'participant_preferences.genotype_encrypted', 'staff_totp.secret_encrypted', 'profile_photos.data_encrypted']) {
      expect(cols).toContain(c);
    }
  });

  it('re-encrypts values under the new key, keeps them readable, and is a no-op the second time', async () => {
    const cookie = await signInNamed(ctx, '0803 944 0001', '+2348039440001', 'Kemi');
    await onboard(ctx, cookie);
    await api(ctx, cookie).get('/participants/me').expect(200);

    const config = ctx.app.get<AppConfig>(APP_CONFIG);
    const rotated: AppConfig = {
      ...config,
      secrets: { ...config.secrets, fieldKeys: new Map([['k2', randomBytes(32)]]), fieldKeyId: 'k2' },
    };
    const oldCrypto = ctx.app.get(CryptoService);
    const newCrypto = new CryptoService(rotated);

    const before = await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: 'Kemi' }, select: { id: true, phoneEncrypted: true } });
    expect(before.phoneEncrypted!.startsWith('v1.')).toBe(true);
    const phone = oldCrypto.decrypt(before.phoneEncrypted!);

    const first = await rotateFieldKeys(ctx.prisma, newCrypto, 2);
    expect(first.failed).toBe(0);
    expect(first.reEncrypted).toBeGreaterThan(1);

    const after = await ctx.prisma.user.findUniqueOrThrow({ where: { id: before.id }, select: { phoneEncrypted: true } });
    expect(after.phoneEncrypted!.startsWith('v2.k2.')).toBe(true);
    expect(newCrypto.decrypt(after.phoneEncrypted!)).toBe(phone);
    // The old key alone can no longer open it.
    expect(() => oldCrypto.decrypt(after.phoneEncrypted!)).toThrow();

    expect(await rotateFieldKeys(ctx.prisma, newCrypto)).toEqual({ columns: first.columns, reEncrypted: 0, failed: 0 });
  });
});
