import { faceVerdict, FaceCheckService, type FoundFace } from '../src/safety/face-check.service';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
const P = { phone: '0803 920 0301', e164: '+2348039200301', name: 'Ifeoluwa' };

const ONE: FoundFace[] = [{ x: 0.3, y: 0.2, w: 0.4, h: 0.4, score: 0.97 }];
const NONE: FoundFace[] = [];
const TWO: FoundFace[] = [
  { x: 0.1, y: 0.2, w: 0.2, h: 0.2, score: 0.96 },
  { x: 0.6, y: 0.2, w: 0.18, h: 0.18, score: 0.93 },
];

/** ADR 0074: the main photo shows one clear face, from our own face check (detection only). */
describe('Face check on the main photo', () => {
  let ctx: TestContext;
  let faces: FaceCheckService;
  /** What the "model" finds, photo by photo, in upload order. */
  let queue: (FoundFace[] | null)[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    faces = ctx.app.get(FaceCheckService);
    faces.detector = () => Promise.resolve(queue.length ? (queue.shift() ?? null) : null);
  });
  afterAll(async () => {
    faces.detector = null;
    await ctx.app.close();
  });
  beforeEach(async () => {
    queue = [];
    await resetDb(ctx);
  });

  const put = (cookie: string, position: number) =>
    ctx.http().put(`/api/v1/participants/me/photos/${position}`).set(H).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350));

  it('decides from the faces found: one clear face, none, too small, or a group', () => {
    expect(faceVerdict(ONE, 0.8)).toBe('ONE_FACE');
    expect(faceVerdict(NONE, 0.8)).toBe('NO_FACE');
    expect(faceVerdict([{ ...ONE[0]!, score: 0.4 }], 0.8)).toBe('NO_FACE');
    expect(faceVerdict(TWO, 1.5)).toBe('MORE_THAN_ONE_FACE');
    // Someone small in the background beside a clear face is still one face.
    expect(faceVerdict([ONE[0]!, { x: 0.8, y: 0.1, w: 0.05, h: 0.05, score: 0.9 }], 0.8)).toBe('ONE_FACE');
    // A tiny face in a wide shot: 4% of the width of a 3:2 photo is 6% of its height.
    expect(faceVerdict([{ x: 0.5, y: 0.5, w: 0.04, h: 0.06, score: 0.95 }], 1.5)).toBe('FACE_TOO_SMALL');
  });

  it('refuses a main photo without one clear face, with a code the app can explain', async () => {
    const cookie = await signInNamed(ctx, P.phone, P.e164, P.name);
    // Test people start with a photo (ADR 0069); a refused one never replaces it.
    const before = await ctx.prisma.profilePhoto.findMany({ select: { updatedAt: true } });
    queue = [NONE];
    expect((await put(cookie, 0).expect(422)).body.code).toBe('NO_FACE');
    queue = [TWO];
    const group = (await put(cookie, 0).expect(422)).body;
    expect(group.code).toBe('MORE_THAN_ONE_FACE');
    expect(group.message).toMatch(/just you/);
    expect(await ctx.prisma.profilePhoto.findMany({ select: { updatedAt: true } })).toEqual(before);
    queue = [ONE];
    await put(cookie, 0).expect(200);
    expect((await ctx.prisma.profilePhoto.findFirstOrThrow()).face).toBe(true);
  });

  it('lets other photos be anything, but never makes one without a face the main photo', async () => {
    const cookie = await signInNamed(ctx, P.phone, P.e164, P.name);
    const a = api(ctx, cookie);
    queue = [ONE, NONE, ONE];
    await put(cookie, 0).expect(200);
    await put(cookie, 1).expect(200); // scenery: fine after the main photo
    await put(cookie, 2).expect(200);
    expect((await a.post('/participants/me/photos/1/main').expect(422)).body.code).toBe('NO_FACE');
    await a.post('/participants/me/photos/2/main').expect(200);

    // Deleting the main photo moves the next photo with a face up, not the scenery.
    const before = await ctx.prisma.profilePhoto.findMany({ orderBy: { position: 'asc' }, select: { face: true } });
    expect(before.map((p) => p.face)).toEqual([true, false, true]);
    await a.del('/participants/me/photos/0').expect(200);
    const after = await ctx.prisma.profilePhoto.findMany({ orderBy: { position: 'asc' }, select: { face: true } });
    expect(after.map((p) => p.face)).toEqual([true, false]);
  });

  it('never refuses when the check could not run, and checks an older photo when it becomes the main one', async () => {
    const cookie = await signInNamed(ctx, P.phone, P.e164, P.name);
    const a = api(ctx, cookie);
    queue = [null, null];
    await put(cookie, 0).expect(200);
    await put(cookie, 1).expect(200);
    expect((await ctx.prisma.profilePhoto.findMany({ orderBy: { position: 'asc' } })).map((p) => p.face)).toEqual([null, null]);
    queue = [NONE];
    expect((await a.post('/participants/me/photos/1/main').expect(422)).body.code).toBe('NO_FACE');
    expect((await ctx.prisma.profilePhoto.findFirstOrThrow({ where: { position: 1 } })).face).toBe(false);
  });
});
