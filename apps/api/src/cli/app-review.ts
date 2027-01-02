/* eslint-disable no-console -- operator CLI: prints counts only */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient, type ConsentType } from '@prisma/client';
import { normalizeEmail } from '@alarina/shared';
import { loadConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { sanitiseJpeg } from '../participants/jpeg';

/**
 * The App Store review world (docs/app-store-submission.md).
 *
 *   node dist/cli/app-review.js setup    # the reviewer's account and fictional demo people
 *   node dist/cli/app-review.js remove   # after approval: deletes every review-world account
 *
 * Everyone it makes is `review_demo`: they only ever see each other, never a real member, and
 * real members never see them. The reviewer signs in as APP_REVIEW_EMAIL with APP_REVIEW_CODE.
 * The demo people are fictional (stock photos, made-up names) and say so in their bios.
 */

if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
const prisma = new PrismaClient();
const crypto = new CryptoService(config);
const PHOTOS = join(__dirname, '..', '..', 'prisma', 'seed-photos');

interface Person {
  name: string;
  gender: 'WOMAN' | 'MAN';
  age: number;
  area: string;
  interests: string[];
  bio: string;
  /** ADR 0084. */
  work: ['EMPLOYED' | 'BUSINESS_OWNER' | 'SELF_EMPLOYED', string];
  photo: string;
}

const REVIEWER: Person = { name: 'Alex', gender: 'WOMAN', age: 30, area: 'LEKKI_AJAH', interests: ['READING', 'TRAVEL', 'FOOD_SPOTS'], bio: 'App Review account.', work: ['EMPLOYED', 'Teacher'], photo: 'w-tolu' };
const DEMO: Person[] = [
  { name: 'Dayo', gender: 'MAN', age: 31, area: 'YABA_SURULERE', interests: ['TECH', 'FITNESS', 'TRAVEL'], bio: 'Demo profile. Builds apps by day, learning the saxophone by night.', work: ['EMPLOYED', 'App developer'], photo: 'm-dayo' },
  { name: 'Emeka', gender: 'MAN', age: 33, area: 'IKEJA_MARYLAND', interests: ['FOOTBALL', 'AFROBEATS_MUSIC', 'COOKING'], bio: 'Demo profile. Engineer who laughs too loud.', work: ['EMPLOYED', 'Engineer'], photo: 'm-emeka' },
  { name: 'Femi', gender: 'MAN', age: 35, area: 'IKOYI_VI_ISLAND', interests: ['FASHION', 'DANCING', 'FOOD_SPOTS'], bio: 'Demo profile. Lawyer with a soft spot for owambe.', work: ['EMPLOYED', 'Lawyer'], photo: 'm-femi' },
  { name: 'Segun', gender: 'MAN', age: 34, area: 'LEKKI_AJAH', interests: ['ENTREPRENEURSHIP', 'BEACH_OUTDOORS', 'LIVE_MUSIC'], bio: 'Demo profile. Beach on Saturdays.', work: ['BUSINESS_OWNER', 'Logistics'], photo: 'm-segun' },
  { name: 'Ayo', gender: 'MAN', age: 32, area: 'YABA_SURULERE', interests: ['LIVE_MUSIC', 'TECH', 'READING'], bio: 'Demo profile. I make playlists for every mood.', work: ['SELF_EMPLOYED', 'Sound engineer'], photo: 'm-ayo' },
];
const COORDINATOR = { name: 'Bayo', photo: 'c-bayo', email: 'review-coordinator@example.com' };

const SINGLE_CONSENTS: ConsentType[] = ['ACCOUNT_REGISTRATION', 'MATCHMAKING_PARTICIPATION', 'PREFERENCE_PROCESSING', 'PROFILE_PHOTO_DISCLOSURE', 'PLATFORM_DISCOVERY', 'MESSAGING'];

async function account(email: string, name: string, now: Date) {
  const emailHash = crypto.lookupHash(normalizeEmail(email) ?? email.toLowerCase());
  return prisma.user.upsert({
    where: { emailHash },
    update: { reviewDemo: true, preferredName: name },
    create: { emailHash, emailEncrypted: crypto.encrypt(email), emailVerifiedAt: now, ageConfirmedAt: now, preferredName: name, reviewDemo: true },
  });
}

async function consents(userId: string, types: ConsentType[]) {
  for (const type of types) {
    if (await prisma.consentRecord.count({ where: { userId, type, withdrawnAt: null, policyVersion: config.policy.combined } })) continue;
    await prisma.consentRecord.create({ data: { userId, type, status: 'GRANTED', policyVersion: config.policy.combined, source: 'WEB_ONBOARDING' } });
  }
}

async function photo(userId: string, file: string) {
  const img = sanitiseJpeg(readFileSync(join(PHOTOS, `${file}.jpg`)));
  await prisma.profilePhoto.upsert({
    where: { userId_position: { userId, position: 0 } },
    update: {},
    create: { userId, position: 0, dataEncrypted: crypto.encrypt(img.data.toString('base64')), width: img.width, height: img.height, sizeBytes: img.data.length },
  });
}

async function single(email: string, p: Person, now: Date): Promise<string> {
  const user = await account(email, p.name, now);
  const dob = new Date(Date.UTC(now.getUTCFullYear() - p.age, 0, 15)).toISOString().slice(0, 10);
  await prisma.participantProfile.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      status: 'ACTIVE',
      activatedAt: now,
      standardsAgreedAt: now,
      dateOfBirthEncrypted: crypto.encrypt(dob),
      state: 'LAGOS',
      area: p.area,
      genderEncrypted: crypto.encrypt(p.gender),
      seekingGenderEncrypted: crypto.encrypt(p.gender === 'WOMAN' ? 'MAN' : 'WOMAN'),
      bio: p.bio,
      workStatus: p.work[0],
      workTitle: p.work[1],
      intention: { create: { intention: 'MARRIAGE_ORIENTED', availableToMeet: true, confirmedAt: now } },
      preferences: {
        create: {
          ageMin: 25,
          ageMax: 45,
          partnerStates: [],
          partnerAreas: [],
          hasChildren: false,
          wantsChildren: 'YES',
          smoking: 'NEVER',
          drinking: 'SOCIALLY',
          dealBreakers: [],
          interests: p.interests,
          genotypeEncrypted: crypto.encrypt('AA'),
        },
      },
      disclosure: { create: { field: 'PHOTO', level: 'AFTER_MUTUAL' } },
    },
  });
  await photo(user.id, p.photo);
  await consents(user.id, [...SINGLE_CONSENTS, 'SENSITIVE_DATA_GENOTYPE']);
  await prisma.user.update({ where: { id: user.id }, data: { relationshipStatus: 'SINGLE', relationshipStatusAt: now } });
  await prisma.matchmakingPoolSetting.upsert({ where: { userId: user.id }, update: { status: 'OPTED_IN', pausedUntil: null }, create: { userId: user.id, status: 'OPTED_IN' } });
  for (const role of ['PARTICIPANT', 'MATCHMAKER'] as const) {
    await prisma.userRole.upsert({ where: { userId_role: { userId: user.id, role } }, update: {}, create: { userId: user.id, role } });
  }
  return user.id;
}

async function friends(a: string, b: string, now: Date) {
  const [lowId, highId] = a < b ? [a, b] : [b, a];
  await prisma.friendship.upsert({
    where: { lowId_highId: { lowId, highId } },
    update: { status: 'ACCEPTED', acceptedAt: now },
    create: { lowId, highId, askedById: a, source: 'INVITE', status: 'ACCEPTED', acceptedAt: now },
  });
}

async function setup() {
  const review = config.otp.review;
  if (!review) throw new Error('Set APP_REVIEW_EMAIL and APP_REVIEW_CODE first.');
  const now = new Date();
  // Someone real already using that address can't be turned into the review account.
  const existing = await prisma.user.findUnique({ where: { emailHash: crypto.lookupHash(normalizeEmail(review.email) ?? review.email) }, select: { reviewDemo: true } });
  if (existing && !existing.reviewDemo) throw new Error('APP_REVIEW_EMAIL belongs to a real account. Choose a new address.');

  const reviewer = await single(review.email, REVIEWER, now);
  const demo: string[] = [];
  for (const p of DEMO) demo.push(await single(`review-${p.name.toLowerCase()}@example.com`, p, now));

  // A married coordinator (recommender only) runs the circle everyone is in.
  const coord = await account(COORDINATOR.email, COORDINATOR.name, now);
  await consents(coord.id, ['ACCOUNT_REGISTRATION', 'PROFILE_PHOTO_DISCLOSURE']);
  await prisma.participantProfile.upsert({ where: { userId: coord.id }, update: {}, create: { userId: coord.id } });
  await photo(coord.id, COORDINATOR.photo);
  await prisma.user.update({ where: { id: coord.id }, data: { shareWithFriends: true, relationshipStatus: 'MARRIED', relationshipStatusAt: now } });
  await prisma.userRole.upsert({ where: { userId_role: { userId: coord.id, role: 'MATCHMAKER' } }, update: {}, create: { userId: coord.id, role: 'MATCHMAKER' } });
  // An approved recommender (ADR 0064), so the circle vouches for its members like a real one.
  await prisma.recommenderApproval.upsert({ where: { userId: coord.id }, update: { status: 'APPROVED', decidedAt: now }, create: { userId: coord.id, status: 'APPROVED', decidedAt: now } });

  const circle =
    (await prisma.circle.findFirst({ where: { ownerId: coord.id }, select: { id: true } })) ??
    (await prisma.circle.create({
      data: { ownerId: coord.id, name: "Bayo's Circle", bio: 'Demo circle for App Review.', listed: true, visibility: 'PUBLIC', visitorPasses: 'AUTO', requirements: [], state: 'LAGOS', cover: 'lagos-skyline' },
      select: { id: true },
    }));
  for (const userId of [reviewer, ...demo]) {
    await prisma.circleMember.upsert({
      where: { circleId_userId: { circleId: circle.id, userId } },
      update: { status: 'ACTIVE' },
      create: { circleId: circle.id, userId, status: 'ACTIVE', vouch: 'KNOWN_PERSONALLY', showInCircle: true, showToVisitors: true, spotlightOptIn: true, joinedAt: now, decidedAt: now },
    });
    await friends(coord.id, userId, now);
  }
  await friends(reviewer, demo[0]!, now);
  console.log(JSON.stringify({ reviewer: 1, demoPeople: demo.length, coordinator: 1, circle: 1 }));
}

async function remove() {
  const ids = (await prisma.user.findMany({ where: { reviewDemo: true }, select: { id: true } })).map((u) => u.id);
  await prisma.circle.deleteMany({ where: { ownerId: { in: ids } } });
  const { count } = await prisma.user.deleteMany({ where: { id: { in: ids } } });
  console.log(JSON.stringify({ removed: count }));
}

const command = process.argv[2];
(command === 'setup' ? setup() : command === 'remove' ? remove() : Promise.reject(new Error('Usage: app-review.js setup | remove')))
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : 'Failed');
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
