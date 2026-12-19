import { CryptoService } from '../src/crypto/crypto.service';
import { MatchingService } from '../src/matching/matching.service';
import { exifSegment, fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 700 00${String(n).padStart(2, '0')}`,
  e164: `+23480370000${String(n).padStart(2, '0')}`,
  name,
});
const B = p(1, 'Bisola');
const D = p(2, 'Dayo');
const O = p(3, 'Ofure');

type Api = ReturnType<typeof api>;
interface Ready {
  cookie: string;
  a: Api;
}

/** Member photos (ADR 0027): shown only after mutual approval, only if shared. */
describe('Member photos', () => {
  let ctx: TestContext;
  let engine: MatchingService;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    ctx = await createTestApp();
    engine = ctx.app.get(MatchingService);
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  const upload = (who: Ready, body: Buffer, type = 'image/jpeg') =>
    ctx
      .http()
      .put('/api/v1/participants/me/photo')
      .set(H)
      .set('Cookie', who.cookie)
      .set('Content-Type', type)
      .send(body);

  async function participant(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Ready> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const a = api(ctx, cookie);
    await onboard(ctx, cookie);
    await a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await a
      .patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' })
      .expect(200);
    await a.post('/participants/me/activate').expect(200);
    await a.post('/verification/start', { consent: true }).expect(200);
    await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
    await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return { cookie, a };
  }

  /** B (with a shared photo) and D, discovered. Returns the pending introduction id. */
  async function discovered(share = true) {
    const b = await participant(B, 'WOMAN');
    const d = await participant(D, 'MAN');
    await upload(b, fakeJpeg(1080, 1350)).expect(200);
    if (share) await b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'AFTER_MUTUAL' }).expect(200);
    expect((await engine.tick()).proposed).toBe(1);
    const [intro] = (await d.a.get('/introductions').expect(200)).body as { id: string }[];
    return { b, d, id: intro!.id };
  }

  async function approveBoth(r: { b: Ready; d: Ready; id: string }) {
    await r.b.a.get(`/introductions/${r.id}`).expect(200);
    await r.d.a.get(`/introductions/${r.id}`).expect(200);
    await r.b.a.post(`/introductions/${r.id}/approve`).expect(200);
    await r.d.a.post(`/introductions/${r.id}/approve`).expect(200);
  }

  describe('uploading', () => {
    it('anyone can add a photo (ADR 0069), and only real JPEGs of a sensible size', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name, { face: false });
      const b = { cookie, a: api(ctx, cookie) };
      expect((await b.a.get('/auth/me').expect(200)).body.hasPhoto).toBe(false);
      await onboard(ctx, cookie);
      await upload(b, Buffer.from('\x89PNG\r\n\x1a\n0000000000', 'binary')).expect(422);
      await upload(b, fakeJpeg(100, 100)).expect(422);
      // Other content types never reach the photo parser.
      await upload(b, fakeJpeg(), 'image/png').expect(422);
      const res = await upload(b, fakeJpeg(1080, 1350)).expect(200);
      expect(res.body.photo.uploaded).toBe(true);
      // Hidden by default: uploading is not sharing.
      expect(res.body.disclosure.PHOTO).toBe('HIDDEN');
      const own = await b.a.get('/participants/me/photo').expect(200);
      expect(own.headers['content-type']).toContain('image/jpeg');
      expect(own.headers['cache-control']).toContain('no-store');
    });

    it('strips location metadata and stores the image encrypted', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      await onboard(ctx, cookie);
      await upload({ cookie, a: api(ctx, cookie) }, fakeJpeg(900, 900, [exifSegment('GPS 6.52N 3.37E')])).expect(200);
      const row = await ctx.prisma.profilePhoto.findFirstOrThrow();
      expect(row.dataEncrypted).not.toContain('/9j/'); // not plain base64 JPEG
      const bytes = Buffer.from(ctx.app.get(CryptoService).decrypt(row.dataEncrypted), 'base64');
      expect(bytes.toString('binary')).not.toContain('GPS');
      expect(bytes.toString('binary')).not.toContain('Exif');
    });

    it('cannot share before uploading; sharing is a separate, revocable consent', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name, { face: false });
      const b = { cookie, a: api(ctx, cookie) };
      await onboard(ctx, cookie);
      await b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'AFTER_MUTUAL' }).expect(422);
      await b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'PREVIEW' }).expect(422);
      await upload(b, fakeJpeg()).expect(200);
      await b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'AFTER_MUTUAL' }).expect(200);
      const active = () =>
        ctx.prisma.consentRecord.count({ where: { type: 'PROFILE_PHOTO_DISCLOSURE', withdrawnAt: null } });
      expect(await active()).toBe(1);
      await b.a.del('/participants/me/photo').expect(200);
      expect(await active()).toBe(0);
      expect(await ctx.prisma.profilePhoto.count()).toBe(0);
      await b.a.get('/participants/me/photo').expect(404);
    });
  });

  describe('disclosure', () => {
    it('never shows the photo before both say yes', async () => {
      const r = await discovered();
      const detail = (await r.d.a.get(`/introductions/${r.id}`).expect(200)).body;
      expect(detail.theirPhoto).toBe(false);
      expect(JSON.stringify(detail.them)).not.toContain('Photo');
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(404);
      // One side approving is not enough.
      await r.b.a.post(`/introductions/${r.id}/approve`).expect(200);
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(404);
    });

    it('shows a shared photo after mutual approval, and records the disclosure', async () => {
      const r = await discovered();
      await approveBoth(r);
      const detail = (await r.d.a.get(`/introductions/${r.id}`).expect(200)).body;
      expect(detail.theirPhoto).toBe(true);
      const img = await r.d.a.get(`/introductions/${r.id}/photo`).expect(200);
      expect(img.headers['content-type']).toContain('image/jpeg');
      expect(img.headers['cache-control']).toContain('no-store');
      const events = await ctx.prisma.disclosureEvent.findMany({ where: { proposalId: r.id, stage: 'MUTUAL' } });
      expect(events.some((e) => e.fields.includes('Photo'))).toBe(true);
      // D's main photo shows too: everyone has one (ADR 0069).
      expect((await r.b.a.get(`/introductions/${r.id}`).expect(200)).body.theirPhoto).toBe(true);
    });

    it('shows the main photo after mutual approval even when not shared for previews (ADR 0069)', async () => {
      const r = await discovered(false);
      await approveBoth(r);
      expect((await r.d.a.get(`/introductions/${r.id}`).expect(200)).body.theirPhoto).toBe(true);
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(200);
    });

    it('stops at once when hidden, deleted or blocked', async () => {
      const r = await discovered();
      await approveBoth(r);
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(200);

      await r.b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'HIDDEN' }).expect(200);
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(404);
      await r.b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'AFTER_MUTUAL' }).expect(200);
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(200);

      await r.d.a.post(`/introductions/${r.id}/block`).expect(204);
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(404);
    });

    it('is never available to anyone outside the introduction', async () => {
      const r = await discovered();
      await approveBoth(r);
      const cookie = await signInNamed(ctx, O.phone, O.e164, O.name);
      const outsider = api(ctx, cookie);
      await outsider.get(`/introductions/${r.id}/photo`).expect(404);
      // Signed-out requests are refused too.
      await ctx.http().get(`/api/v1/introductions/${r.id}/photo`).set(H).expect(401);
    });

    it('keeps only the main photo when the person leaves matchmaking (ADR 0069)', async () => {
      const r = await discovered();
      const bId = (await r.b.a.get('/auth/me').expect(200)).body.id as string;
      await ctx.http().put('/api/v1/participants/me/photos/1').set(H).set('Cookie', r.b.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
      await r.b.a.post('/participants/me/withdraw').expect(200);
      expect((await ctx.prisma.profilePhoto.findMany({ where: { userId: bId }, select: { position: true } })).map((x) => x.position)).toEqual([0]);
      expect(await ctx.prisma.consentRecord.count({ where: { userId: bId, type: 'PROFILE_PHOTO_DISCLOSURE', withdrawnAt: null } })).toBe(1);
      expect((await r.b.a.get('/auth/me').expect(200)).body.hasPhoto).toBe(true);
      // Nothing about the introduction shows it any more.
      await r.d.a.get(`/introductions/${r.id}/photo`).expect(404);
    });
  });
});
