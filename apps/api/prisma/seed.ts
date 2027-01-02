/**
 * Local/staging seed data. ALL PEOPLE BELOW ARE FICTIONAL. Never add real personal data.
 * Phone numbers use the +234 800 000 00xx block and emails use example.com (reserved, never
 * delivered). Each person can sign in by email, so the seed works with SMS switched off (ADR 0024).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient, type ConsentType, type Role } from '@prisma/client';
import { sanitiseJpeg } from '../src/participants/jpeg';
import { loadConfig } from '../src/config/env';
import { CryptoService } from '../src/crypto/crypto.service';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
if (config.isProduction) throw new Error('Refusing to seed a production environment.');

const prisma = new PrismaClient();
const crypto = new CryptoService(config);

/**
 * Staff test accounts all use the name Ayodeji; the part after the dot is the unit
 * (ayodeji.safety@example.com is the safety reviewer). Each holds only its own staff role.
 */
const STAFF: { unit: string; phone: string; role: Role }[] = [
  { unit: 'admin', phone: process.env.SEED_SUPER_ADMIN_PHONE ?? '+2348000000001', role: 'SUPER_ADMIN' },
  { unit: 'ops', phone: '+2348000000006', role: 'OPERATIONS_ADMIN' },
  { unit: 'safety', phone: '+2348000000007', role: 'SAFETY_REVIEWER' },
  { unit: 'review', phone: '+2348000000008', role: 'VERIFICATION_REVIEWER' },
  { unit: 'support', phone: '+2348000000005', role: 'SUPPORT_AGENT' },
  { unit: 'analytics', phone: '+2348000000009', role: 'ANALYST' },
];
const staffEmail = (unit: string) => `ayodeji.${unit}@example.com`;

const people: { phone: string; email: string; preferredName: string; roles: Role[] }[] = [
  ...STAFF.map((s) => ({ phone: s.phone, email: staffEmail(s.unit), preferredName: 'Ayodeji', roles: ['MATCHMAKER', s.role] as Role[] })),
  {
    phone: '+2348000000002',
    email: 'adaeze@example.com',
    preferredName: 'Lolade',
    roles: ['MATCHMAKER'],
  },
  {
    phone: '+2348000000003',
    email: 'tunde@example.com',
    preferredName: 'Ken',
    roles: ['MATCHMAKER'],
  },
  {
    phone: '+2348000000004',
    email: 'zainab@example.com',
    preferredName: 'Yosola',
    roles: ['MATCHMAKER'],
  },
];

async function main(): Promise<void> {
  // Earlier staff test accounts: rename the ones that share a phone with the new set (above),
  // and take staff roles off anyone else so only the Ayodeji accounts hold them.
  const staffPhoneHashes = STAFF.map((x) => crypto.lookupHash(x.phone));
  await prisma.userRole.deleteMany({
    where: { role: { in: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SAFETY_REVIEWER', 'VERIFICATION_REVIEWER', 'SUPPORT_AGENT', 'ANALYST'] }, user: { phoneHash: { notIn: staffPhoneHashes } } },
  });
  for (const x of STAFF) {
    // One staff role each, even if an earlier seed gave this phone a different one.
    await prisma.userRole.deleteMany({ where: { user: { phoneHash: crypto.lookupHash(x.phone) }, role: { notIn: ['MATCHMAKER', 'PARTICIPANT', x.role] } } });
  }
  for (const p of people) {
    const phoneHash = crypto.lookupHash(p.phone);
    const email = {
      emailHash: crypto.lookupHash(p.email.toLowerCase()),
      emailEncrypted: crypto.encrypt(p.email.toLowerCase()),
      emailVerifiedAt: new Date(),
    };
    const user = await prisma.user.upsert({
      where: { phoneHash },
      update: { preferredName: p.preferredName, ...email },
      create: {
        phoneHash,
        phoneEncrypted: crypto.encrypt(p.phone),
        phoneVerifiedAt: new Date(),
        ...email,
        ageConfirmedAt: new Date(),
        preferredName: p.preferredName,
        consents: {
          create: {
            type: 'ACCOUNT_REGISTRATION',
            status: 'GRANTED',
            policyVersion: config.policy.combined,
            source: 'WEB_SIGN_IN',
          },
        },
      },
    });
    for (const role of p.roles) {
      await prisma.userRole.upsert({
        where: { userId_role: { userId: user.id, role } },
        update: {},
        create: { userId: user.id, role },
      });
    }
  }
  await prisma.featureFlag.upsert({
    where: { key: 'platform_discovery' },
    update: {},
    create: {
      key: 'platform_discovery',
      enabled: false,
      description: 'Platform-wide candidate discovery (Phase 5). Off until matching ships.',
    },
  });
  const demo = await seedCircles();
  process.stdout.write(`Seeded ${people.length} fictional users and ${demo} demo circle members.\n`);
}

// ─── Demo circles (ADR 0031) ─────────────────────────────────────────────────
// Fictional people shown with photos of models from Unsplash (credits in docs/brand.md), never
// real members. Sign in as zainab@example.com to try everything: she holds passes to two
// circles, has a Spotlight offer, two people who like her, a pending request, and her own
// circle with members and join requests.

type Demo = {
  name: string;
  gender: 'WOMAN' | 'MAN';
  age: number;
  area: string;
  interests: string[];
  bio: string;
  /** ADR 0084. */
  work: ['EMPLOYED' | 'BUSINESS_OWNER' | 'SELF_EMPLOYED', string];
  photo: string;
  email?: string;
  /** ADR 0038; AA when not given. */
  genotype?: 'AS';
};

const demoMembers: Demo[] = [
  { name: 'Yosola', email: 'zainab@example.com', gender: 'WOMAN', age: 29, area: 'LEKKI_AJAH', interests: ['READING', 'TRAVEL', 'FOOD_SPOTS'], bio: 'Product designer. Sunday brunch, long walks, better playlists.', work: ['EMPLOYED', 'Product designer'], photo: 'w-zainab' },
  { name: 'Ken', email: 'tunde@example.com', gender: 'MAN', age: 33, area: 'IKEJA_MARYLAND', interests: ['FOOTBALL', 'AFROBEATS_MUSIC', 'COOKING'], bio: 'Engineer who laughs too loud. My jollof is undefeated.', work: ['EMPLOYED', 'Civil engineer'], photo: 'm-tunde' },
  { name: 'Uncle Sam', gender: 'MAN', age: 31, area: 'YABA_SURULERE', interests: ['TECH', 'FITNESS', 'TRAVEL'], bio: 'Building a fintech by day, learning the saxophone by night.', work: ['BUSINESS_OWNER', 'Fintech'], photo: 'm-emeka' },
  { name: 'Bamzy', gender: 'MAN', age: 30, area: 'LEKKI_AJAH', interests: ['ART_DESIGN', 'PHOTOGRAPHY', 'FILM_SERIES'], bio: 'Architect. I notice good light and good people.', work: ['EMPLOYED', 'Architect'], photo: 'm-dayo' },
  { name: 'Segun', gender: 'MAN', age: 34, area: 'IKOYI_VI_ISLAND', interests: ['ENTREPRENEURSHIP', 'BEACH_OUTDOORS', 'LIVE_MUSIC'], bio: 'Runs a small logistics company. Beach on Saturdays, church on Sundays.', work: ['BUSINESS_OWNER', 'Logistics'], photo: 'm-segun' },
  { name: 'Zakii', genotype: 'AS', gender: 'MAN', age: 36, area: 'GBAGADA_MAGODO_KETU', interests: ['READING', 'VOLUNTEERING', 'FOOTBALL'], bio: 'Doctor. Quiet until you mention Arsenal.', work: ['EMPLOYED', 'Doctor'], photo: 'm-chidi' },
  { name: 'Vic Riches', gender: 'MAN', age: 35, area: 'IKOYI_VI_ISLAND', interests: ['FASHION', 'DANCING', 'FOOD_SPOTS'], bio: 'Lawyer with a soft spot for owambe.', work: ['EMPLOYED', 'Lawyer'], photo: 'm-femi' },
  { name: 'Emmanuel', gender: 'MAN', age: 32, area: 'YABA_SURULERE', interests: ['LIVE_MUSIC', 'TECH', 'COOKING'], bio: 'Sound engineer. I make playlists for every mood.', work: ['SELF_EMPLOYED', 'Sound engineer'], photo: 'm-ayo' },
  { name: 'Tola', gender: 'WOMAN', age: 28, area: 'YABA_SURULERE', interests: ['DANCING', 'NOLLYWOOD', 'COOKING'], bio: 'Teacher. I will absolutely make you try my pepper soup.', work: ['EMPLOYED', 'Teacher'], photo: 'w-amara' },
  { name: 'Adebola', gender: 'WOMAN', age: 32, area: 'IKEJA_MARYLAND', interests: ['FAITH_COMMUNITY', 'READING', 'VOLUNTEERING'], bio: 'Accountant, choir alto, aunty to five.', work: ['EMPLOYED', 'Accountant'], photo: 'w-ifeoma' },
  { name: 'Yinka', gender: 'WOMAN', age: 30, area: 'LEKKI_AJAH', interests: ['TECH', 'TRAVEL', 'PHOTOGRAPHY'], bio: 'Data analyst. 14 countries and counting.', work: ['EMPLOYED', 'Data analyst'], photo: 'w-tolu' },
  { name: 'Tosan', genotype: 'AS', gender: 'WOMAN', age: 31, area: 'IKOYI_VI_ISLAND', interests: ['FITNESS', 'BEACH_OUTDOORS', 'FOOD_SPOTS'], bio: 'Physio. Early runs, late dinners.', work: ['EMPLOYED', 'Physiotherapist'], photo: 'w-kemi' },
  { name: 'Tobi', gender: 'WOMAN', age: 27, area: 'FESTAC_APAPA_AMUWO', interests: ['ART_DESIGN', 'FASHION', 'AFROBEATS_MUSIC'], bio: 'Fashion designer. Ankara everything.', work: ['BUSINESS_OWNER', 'Fashion design'], photo: 'w-adaeze' },
  { name: 'Tope', gender: 'WOMAN', age: 29, area: 'IKEJA_MARYLAND', interests: ['READING', 'FILM_SERIES', 'TRAVEL'], bio: 'Journalist. Ask me about the best suya in every city.', work: ['EMPLOYED', 'Journalist'], photo: 'w-nneka' },
  { name: 'Mofesola', gender: 'WOMAN', age: 33, area: 'GBAGADA_MAGODO_KETU', interests: ['ENTREPRENEURSHIP', 'FASHION', 'FAITH_COMMUNITY'], bio: 'I run a bakery. Yes, I will bring cake.', work: ['BUSINESS_OWNER', 'Bakery'], photo: 'w-bisi' },
  { name: 'Ada', gender: 'WOMAN', age: 26, area: 'LEKKI_AJAH', interests: ['DANCING', 'LIVE_MUSIC', 'BEACH_OUTDOORS'], bio: 'Junior doctor, weekend dancer, terrible at goodbyes.', work: ['EMPLOYED', 'Doctor'], photo: 'w-ada' },
];

/** Recommenders who only run a circle (no matchmaking profile of their own). */
const demoRecommenders = [
  { name: 'Joan', email: 'kemisola.demo@example.com' },
  { name: 'Dr Mann', email: 'ngozi.demo@example.com' },
  { name: 'Gideon', email: 'bayo.demo@example.com' },
  { name: 'Iyke', email: 'ifeanyi.demo@example.com' },
];

/**
 * Brand-new accounts with nothing filled in yet, for trying setup from the start. Gender is
 * chosen during setup, so the names only hint at who to pick. Re-seeding never resets them.
 */
const freshAccounts = [
  { name: 'Funmi', email: 'funmi.new@example.com' },
  { name: 'Ola', email: 'kunle.new@example.com' },
];

/** Coordinators' photos (models via Unsplash, credits in docs/brand.md). */
const coordinatorPhotos: [email: string, photo: string][] = [
  ['adaeze@example.com', 'c-adaeze'],
  ['ngozi.demo@example.com', 'c-ngozi'],
  ['bayo.demo@example.com', 'c-bayo'],
];

type DemoCircle = {
  owner: string; // email
  name: string | null;
  bio: string;
  state: 'LAGOS' | 'FCT' | 'RIVERS' | 'OYO';
  /** A bundled cover photo key (CIRCLE_COVERS). */
  cover: string;
  members: string[];
  hidden?: string[];
  /** Members waiting on a pass they asked for. */
  asks?: string[];
  passes?: string[];
  requests?: [string, string, 'FRIEND' | 'MUTUAL_FRIEND' | 'NOT_MET', string?][];
  /** Joined in the last day: shown first with a "New to the circle" ribbon (ADR 0032). */
  newcomers?: string[];
  /** Brought in by a member (second name) and waiting for the coordinator. */
  broughtIn?: [string, string][];
  /** Asked in and waiting for their own yes: [person, member who brought them, or null = the coordinator]. */
  invites?: [string, string | null][];
  visibility?: 'PRIVATE' | 'FRIENDS' | 'PUBLIC';
  visitorPasses?: 'OFF' | 'AUTO' | 'ASK';
  requirements?: ('EMAIL_VERIFIED' | 'ID_VERIFIED' | 'PROFILE_COMPLETE' | 'INTENTION_SET' | 'SAME_STATE')[];
  /** Members who chose "Show me to visitors". */
  visitorsSee?: string[];
  /** People outside asking the coordinator to visit. */
  visitAsks?: string[];
};

/** Friends beyond each coordinator and their members (who are friends automatically). */
const demoFriends: [string, string][] = [
  ['Yosola', 'Yinka'],
  ['Yosola', 'Tola'],
  ['Yosola', 'Vic Riches'],
  ['Yosola', 'Tosan'],
  ['Tola', 'Mofesola'],
];
/** Friend requests waiting for the second person. */
const demoFriendRequests: [string, string][] = [['Iyke', 'Yosola']];

const ops = staffEmail('admin');
const demoCircles: DemoCircle[] = [
  {
    owner: 'adaeze@example.com',
    name: 'Lolade’s Ready for Love',
    cover: 'lagos-skyline',
    bio: 'Friends from uni, church and work. Kind, ambitious, ready for something real.',
    state: 'LAGOS',
    members: ['Yosola', 'Ken', 'Uncle Sam', 'Bamzy', 'Segun', 'Zakii', 'Vic Riches', 'Tola', 'Adebola', 'Yinka', 'Tosan', 'Tobi'],
    hidden: ['Yosola'],
    newcomers: ['Bamzy'],
  },
  {
    owner: 'ifeanyi.demo@example.com',
    name: 'Iyke’s Plus-One Wanted',
    visibility: 'PUBLIC',
    visitorPasses: 'AUTO',
    requirements: ['PROFILE_COMPLETE', 'INTENTION_SET'],
    visitorsSee: ['Uncle Sam', 'Yinka', 'Bamzy', 'Segun'],
    cover: 'workspace',
    bio: 'Builders, designers and product people. Smart, funny, terrible at replying to texts.',
    state: 'LAGOS',
    members: ['Uncle Sam', 'Yinka', 'Bamzy', 'Tope', 'Ken', 'Tosan', 'Segun'],
  },
  {
    owner: 'kemisola.demo@example.com',
    name: 'Joan’s Love Stories',
    cover: 'books',
    bio: 'We read one book a month and eat far too much small chops.',
    state: 'LAGOS',
    members: ['Yinka', 'Bamzy', 'Emmanuel', 'Ada', 'Vic Riches', 'Yosola'],
    hidden: ['Yosola'],
    passes: ['Yosola'],
  },
  {
    owner: ops,
    name: 'AY’s Capital Hearts',
    cover: 'city-fog',
    bio: 'Colleagues and friends across Abuja.',
    state: 'FCT',
    members: ['Zakii', 'Adebola', 'Tope', 'Emmanuel', 'Mofesola', 'Tosan'],
  },
  {
    owner: 'ngozi.demo@example.com',
    name: 'Dr Mann’s Hearts in Harmony',
    cover: 'music',
    bio: 'Port Harcourt choir family and the friends who come for the after-party.',
    state: 'RIVERS',
    members: ['Tola', 'Segun', 'Ada', 'Mofesola'],
  },
  {
    owner: 'bayo.demo@example.com',
    name: 'Gideon’s Single & Ready',
    cover: 'campus',
    bio: 'University of Ibadan class of 2015, still loud, still close.',
    state: 'OYO',
    members: ['Vic Riches', 'Mofesola', 'Uncle Sam', 'Tope', 'Tola'],
    invites: [['Yosola', 'Vic Riches']],
  },
  {
    owner: 'zainab@example.com',
    name: 'Yosola’s Open Hearts',
    cover: 'lagos-sunset',
    bio: 'My favourite humans. Warm, a little chaotic, all heart.',
    state: 'LAGOS',
    members: ['Tola', 'Ken', 'Tosan'],
    asks: ['Ken'],
    visitorPasses: 'ASK',
    requirements: ['PROFILE_COMPLETE'],
    visitAsks: ['Zakii'],
    broughtIn: [['Mofesola', 'Tola']],
    requests: [['Emmanuel', 'We met at Tolu’s birthday. I made the playlist, remember?', 'FRIEND']],
  },
];

/** Demo pairs (sender, receiver, circle owner) that already said "Interested". */
const demoInterests: [string, string, string][] = [
  ['Uncle Sam', 'Yosola', 'adaeze@example.com'],
  ['Emmanuel', 'Yosola', 'kemisola.demo@example.com'],
];

const DEMO_CONSENTS: ConsentType[] = [
  'ACCOUNT_REGISTRATION',
  'MATCHMAKING_PARTICIPATION',
  'PREFERENCE_PROCESSING',
  'PROFILE_PHOTO_DISCLOSURE',
  // ADR 0034: demo members are open, so a newcomer sees people in Discover straight away.
  'PLATFORM_DISCOVERY',
];

const demoEmail = (d: Demo) => d.email ?? `${d.name.toLowerCase()}.demo@example.com`;

async function grantConsents(userId: string, types: ConsentType[]) {
  for (const type of types) {
    const has = await prisma.consentRecord.count({ where: { userId, type, withdrawnAt: null } });
    if (!has) {
      await prisma.consentRecord.create({
        data: { userId, type, status: 'GRANTED', policyVersion: config.policy.combined, source: 'WEB_ONBOARDING' },
      });
    }
  }
}

async function demoUser(email: string, name: string, now: Date) {
  const emailHash = crypto.lookupHash(email.toLowerCase());
  return prisma.user.upsert({
    where: { emailHash },
    update: {},
    create: {
      emailHash,
      emailEncrypted: crypto.encrypt(email),
      emailVerifiedAt: now,
      ageConfirmedAt: now,
      preferredName: name,
    },
  });
}

/** Friends both ways (ADR 0032): stored once per pair, lower id first. */
async function befriend(a: string, b: string, source: 'CIRCLE' | 'REQUEST' | 'INVITE', accepted = true) {
  if (a === b) return;
  const [lowId, highId] = a < b ? [a, b] : [b, a];
  const now = new Date();
  await prisma.friendship.upsert({
    where: { lowId_highId: { lowId, highId } },
    update: accepted ? { status: 'ACCEPTED', acceptedAt: now } : {},
    create: { lowId, highId, askedById: a, source, status: accepted ? 'ACCEPTED' : 'PENDING', acceptedAt: accepted ? now : null },
  });
}

async function seedCircles(): Promise<number> {
  const now = new Date();
  const ids = new Map<string, string>(); // member name -> user id

  for (const [i, d] of demoMembers.entries()) {
    const user = await demoUser(demoEmail(d), d.name, now);
    ids.set(d.name, user.id);
    const dob = new Date(Date.UTC(now.getUTCFullYear() - d.age, 0, 10 + i)).toISOString().slice(0, 10);
    await prisma.participantProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        status: 'ACTIVE',
        activatedAt: now,
        dateOfBirthEncrypted: crypto.encrypt(dob),
        state: 'LAGOS',
        area: d.area,
        genderEncrypted: crypto.encrypt(d.gender),
        seekingGenderEncrypted: crypto.encrypt(d.gender === 'WOMAN' ? 'MAN' : 'WOMAN'),
        bio: d.bio,
        workStatus: d.work[0],
        workTitle: d.work[1],
        intention: { create: { intention: 'MARRIAGE_ORIENTED', availableToMeet: true, confirmedAt: now } },
        preferences: {
          create: {
            ageMin: 24,
            ageMax: 45,
            partnerStates: [],
            partnerAreas: [],
            hasChildren: false,
            wantsChildren: 'YES',
            smoking: 'NEVER',
            drinking: 'SOCIALLY',
            dealBreakers: [],
            interests: d.interests,
          },
        },
        disclosure: { create: { field: 'PHOTO', level: 'AFTER_MUTUAL' } },
      },
    });
    const img = sanitiseJpeg(readFileSync(join(__dirname, 'seed-photos', `${d.photo}.jpg`)));
    await prisma.profilePhoto.upsert({
      where: { userId_position: { userId: user.id, position: 0 } },
      update: {},
      create: {
        userId: user.id,
        position: 0,
        dataEncrypted: crypto.encrypt(img.data.toString('base64')),
        width: img.width,
        height: img.height,
        sizeBytes: img.data.length,
      },
    });
    await grantConsents(user.id, [...DEMO_CONSENTS, 'SENSITIVE_DATA_GENOTYPE']);
    // ADR 0048: only singles take part.
    await prisma.user.update({ where: { id: user.id }, data: { relationshipStatus: 'SINGLE', relationshipStatusAt: now } });
    // ADR 0038: most demo singles are AA; Chidi and Kemi are AS, so they never see each other.
    await prisma.participantPreferences.update({ where: { userId: user.id }, data: { genotypeEncrypted: crypto.encrypt(d.genotype ?? 'AA') } });
    await prisma.matchmakingPoolSetting.upsert({
      where: { userId: user.id },
      update: { status: 'OPTED_IN', pausedUntil: null },
      create: { userId: user.id, status: 'OPTED_IN' },
    });
    // Like every real account (signup grants MATCHMAKER), demo singles can also match friends.
    for (const role of ['PARTICIPANT', 'MATCHMAKER'] as const) {
      await prisma.userRole.upsert({
        where: { userId_role: { userId: user.id, role } },
        update: {},
        create: { userId: user.id, role },
      });
    }
  }

  for (const r of [...demoRecommenders, ...freshAccounts]) {
    const user = await demoUser(r.email, r.name, now);
    await grantConsents(user.id, ['ACCOUNT_REGISTRATION']);
  }
  for (const r of freshAccounts) {
    const userId = (await demoUser(r.email, r.name, now)).id;
    await prisma.userRole.upsert({ where: { userId_role: { userId, role: 'MATCHMAKER' } }, update: {}, create: { userId, role: 'MATCHMAKER' } });
  }

  // Coordinators aren't singles, but they have a photo their friends see (friend chats, the
  // friends list, "Run by"). It needs a profile that isn't in matchmaking: left at ONBOARDING.
  for (const [email, photo] of coordinatorPhotos) {
    const user = await prisma.user.findFirstOrThrow({ where: { emailHash: crypto.lookupHash(email) } });
    await prisma.participantProfile.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } });
    await prisma.disclosurePermission.upsert({
      where: { userId_field: { userId: user.id, field: 'PHOTO' } },
      update: { level: 'AFTER_MUTUAL' },
      create: { userId: user.id, field: 'PHOTO', level: 'AFTER_MUTUAL' },
    });
    const img = sanitiseJpeg(readFileSync(join(__dirname, 'seed-photos', `${photo}.jpg`)));
    await prisma.profilePhoto.upsert({
      where: { userId_position: { userId: user.id, position: 0 } },
      update: {},
      create: {
        userId: user.id,
        position: 0,
        dataEncrypted: crypto.encrypt(img.data.toString('base64')),
        width: img.width,
        height: img.height,
        sizeBytes: img.data.length,
      },
    });
    await grantConsents(user.id, ['ACCOUNT_REGISTRATION', 'PROFILE_PHOTO_DISCLOSURE']);
    // They chose "Friends can see my photos". These coordinators are married: recommenders only (ADR 0048).
    await prisma.user.update({ where: { id: user.id }, data: { shareWithFriends: true, relationshipStatus: 'MARRIED', relationshipStatusAt: new Date() } });
  }

  const circleIds = new Map<string, string>(); // owner email -> circle id
  for (const dc of demoCircles) {
    const owner = await prisma.user.findFirstOrThrow({ where: { emailHash: crypto.lookupHash(dc.owner.toLowerCase()) } });
    // A demo circle handed to someone else in the dev database stays with them.
    const handedOver = dc.name ? await prisma.circle.findFirst({ where: { name: dc.name, ownerId: { not: owner.id } }, select: { id: true } }) : null;
    if (handedOver) {
      circleIds.set(dc.owner, handedOver.id);
      continue;
    }
    // Everyone joined a while ago, except this circle's newcomers (last night).
    const joined = (name: string) => new Date(now.getTime() - (dc.newcomers?.includes(name) ? 12 * 3_600_000 : 20 * 86_400_000));
    await prisma.userRole.upsert({
      where: { userId_role: { userId: owner.id, role: 'MATCHMAKER' } },
      update: {},
      create: { userId: owner.id, role: 'MATCHMAKER' },
    });
    // Coordinators may run several circles (ADR 0033); the seed keeps each demo one in their first.
    const first = await prisma.circle.findFirst({ where: { ownerId: owner.id }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    const circle = await prisma.circle.upsert({
      where: { id: first?.id ?? '00000000-0000-0000-0000-000000000000' },
      update: {
        cover: dc.cover,
        name: dc.name,
        visibility: dc.visibility ?? 'PUBLIC',
        listed: (dc.visibility ?? 'PUBLIC') === 'PUBLIC',
        visitorPasses: dc.visitorPasses ?? 'AUTO',
        requirements: dc.requirements ?? [],
      },
      create: {
        ownerId: owner.id,
        name: dc.name,
        bio: dc.bio,
        listed: (dc.visibility ?? 'PUBLIC') === 'PUBLIC',
        visibility: dc.visibility ?? 'PUBLIC',
        visitorPasses: dc.visitorPasses ?? 'AUTO',
        requirements: dc.requirements ?? [],
        state: dc.state,
        cover: dc.cover,
      },
    });
    circleIds.set(dc.owner, circle.id);
    for (const [i, name] of dc.members.entries()) {
      await prisma.circleMember.upsert({
        where: { circleId_userId: { circleId: circle.id, userId: ids.get(name)! } },
        update: { joinedAt: joined(name) },
        create: {
          circleId: circle.id,
          userId: ids.get(name)!,
          status: 'ACTIVE',
          vouch: i % 3 === 2 ? 'THROUGH_FRIEND' : 'KNOWN_PERSONALLY',
          showInCircle: !dc.hidden?.includes(name),
          spotlightOptIn: true,
          joinedAt: joined(name),
          decidedAt: now,
        },
      });
      await befriend(owner.id, ids.get(name)!, 'CIRCLE');
    }
    for (const name of dc.visitorsSee ?? []) {
      await prisma.circleMember.update({ where: { circleId_userId: { circleId: circle.id, userId: ids.get(name)! } }, data: { showToVisitors: true } });
    }
    for (const name of dc.visitAsks ?? []) {
      const seekerId = ids.get(name)!;
      await prisma.circleVisitRequest.deleteMany({ where: { circleId: circle.id, seekerId } });
      await prisma.circleVisitRequest.create({ data: { circleId: circle.id, seekerId } });
    }
    for (const [name, by] of dc.broughtIn ?? []) {
      await befriend(ids.get(by)!, ids.get(name)!, 'REQUEST');
      await prisma.circleMember.upsert({
        where: { circleId_userId: { circleId: circle.id, userId: ids.get(name)! } },
        update: { status: 'REQUESTED', broughtById: ids.get(by)!, requestedAt: now },
        create: { circleId: circle.id, userId: ids.get(name)!, status: 'REQUESTED', broughtById: ids.get(by)!, invitedAt: now, requestedAt: now },
      });
    }
    for (const [name, by] of dc.invites ?? []) {
      if (by) await befriend(ids.get(by)!, ids.get(name)!, 'REQUEST');
      else await befriend(owner.id, ids.get(name)!, 'REQUEST');
      await prisma.circleMember.upsert({
        where: { circleId_userId: { circleId: circle.id, userId: ids.get(name)! } },
        update: { status: 'INVITED', broughtById: by ? ids.get(by)! : null, vouch: by ? null : 'KNOWN_PERSONALLY', invitedAt: now, joinedAt: null },
        create: { circleId: circle.id, userId: ids.get(name)!, status: 'INVITED', broughtById: by ? ids.get(by)! : null, vouch: by ? null : 'KNOWN_PERSONALLY', invitedAt: now },
      });
    }
    for (const name of dc.asks ?? []) {
      await prisma.circleMember.update({
        where: { circleId_userId: { circleId: circle.id, userId: ids.get(name)! } },
        data: { passAskedAt: now, passAskOpen: true },
      });
    }
    for (const [name, note, relation, mutualFriend] of dc.requests ?? []) {
      await prisma.circleMember.upsert({
        where: { circleId_userId: { circleId: circle.id, userId: ids.get(name)! } },
        update: { noteEncrypted: note ? crypto.encrypt(note) : null, relation, mutualFriend: mutualFriend ?? null },
        create: { circleId: circle.id, userId: ids.get(name)!, status: 'REQUESTED', noteEncrypted: note ? crypto.encrypt(note) : null, relation, mutualFriend: mutualFriend ?? null, requestedAt: now },
      });
    }
    for (const name of dc.passes ?? []) {
      const seekerId = ids.get(name)!;
      const pass = await prisma.circlePass.findFirst({
        where: { circleId: circle.id, seekerId, revokedAt: null, expiresAt: { gt: now } },
      });
      if (!pass) {
        await prisma.circlePass.create({
          data: { circleId: circle.id, seekerId, expiresAt: new Date(now.getTime() + 7 * 86_400_000) },
        });
      }
    }
  }

  // Adaeze runs more than one circle (ADR 0033), so her friends see a card for each, each with its
  // own Ask to join and Visit. Amara isn't in these, so signed in as Amara both show.
  const adaeze = await prisma.user.findFirstOrThrow({ where: { emailHash: crypto.lookupHash('adaeze@example.com') } });
  const extra: { name: string; bio: string; cover: string; visitorPasses: 'AUTO' | 'ASK'; members: string[]; visitorsSee: string[] }[] = [
    { name: 'Lolade’s Sunday Sweethearts', bio: 'Choir, house fellowship and Sunday lunch regulars.', cover: 'music', visitorPasses: 'ASK', members: ['Ken', 'Adebola', 'Vic Riches', 'Tosan'], visitorsSee: ['Adebola', 'Vic Riches'] },
    { name: 'Lolade’s Single & Thriving', bio: 'Colleagues past and present. Driven, kind and fun after 6pm.', cover: 'workspace', visitorPasses: 'AUTO', members: ['Uncle Sam', 'Zakii', 'Yinka', 'Tobi'], visitorsSee: ['Uncle Sam', 'Yinka', 'Tobi'] },
  ];
  for (const x of extra) {
    const found = await prisma.circle.findFirst({ where: { ownerId: adaeze.id, name: x.name }, select: { id: true } });
    const settings = { bio: x.bio, cover: x.cover, visibility: 'FRIENDS' as const, listed: false, visitorPasses: x.visitorPasses, state: 'LAGOS' as const };
    const circle = found
      ? await prisma.circle.update({ where: { id: found.id }, data: settings })
      : await prisma.circle.create({ data: { ownerId: adaeze.id, name: x.name, ...settings } });
    for (const [i, name] of x.members.entries()) {
      const userId = ids.get(name)!;
      await prisma.circleMember.upsert({
        where: { circleId_userId: { circleId: circle.id, userId } },
        update: { status: 'ACTIVE', showToVisitors: x.visitorsSee.includes(name) },
        create: { circleId: circle.id, userId, status: 'ACTIVE', vouch: i % 2 ? 'THROUGH_FRIEND' : 'KNOWN_PERSONALLY', showInCircle: true, showToVisitors: x.visitorsSee.includes(name), joinedAt: new Date(now.getTime() - 15 * 86_400_000), decidedAt: now },
      });
      await befriend(adaeze.id, userId, 'CIRCLE');
    }
    // Adaeze offers Amara (a friend outside Lolade’s Single & Thriving) a 3-day pass (ADR 0049): Amara sees it in her
    // Circles inbox and on Adaeze's page. Re-running the seed offers it again if it was answered.
    if (x.name === 'Lolade’s Single & Thriving') {
      const amara = ids.get('Tola')!;
      const open = await prisma.circlePassOffer.findFirst({ where: { circleId: circle.id, friendId: amara, status: 'PENDING', expiresAt: { gt: now } } });
      if (!open) {
        await prisma.circlePassOffer.updateMany({ where: { circleId: circle.id, friendId: amara, status: { not: 'WITHDRAWN' } }, data: { status: 'WITHDRAWN' } });
        await prisma.circlePass.updateMany({ where: { circleId: circle.id, seekerId: amara, revokedAt: null }, data: { revokedAt: now } });
        await prisma.circlePassOffer.create({ data: { circleId: circle.id, friendId: amara, days: 3, expiresAt: new Date(now.getTime() + 7 * 86_400_000) } });
      }
    }
  }

  for (const [a, b] of demoFriends) await befriend(ids.get(a)!, ids.get(b)!, 'REQUEST');
  // Friends who chose "Friends can see my photos and basics".
  await prisma.user.updateMany({ where: { id: { in: ['Yinka', 'Tola', 'Tosan', 'Yosola', 'Mofesola'].map((n) => ids.get(n)!) } }, data: { shareWithFriends: true } });
  for (const [from, to] of demoFriendRequests) {
    const fromUser = ids.get(from) ?? (await prisma.user.findFirstOrThrow({ where: { preferredName: from } })).id;
    await befriend(fromUser, ids.get(to)!, 'REQUEST', false);
  }

  // Re-running the seed refills Zainab's Discover: her own "Not now" and unanswered "Interested"
  // are cleared (matches she already made stay).
  await prisma.interest.deleteMany({ where: { fromId: ids.get('Yosola')!, status: { in: ['PASSED', 'PENDING'] } } });

  for (const [from, to, owner] of demoInterests) {
    await prisma.interest.upsert({
      where: { fromId_toId: { fromId: ids.get(from)!, toId: ids.get(to)! } },
      update: {},
      create: {
        fromId: ids.get(from)!,
        toId: ids.get(to)!,
        circleId: circleIds.get(owner)!,
        source: 'PASS',
        status: 'PENDING',
        expiresAt: new Date(now.getTime() + 14 * 86_400_000),
      },
    });
  }

  // A short, fictional chat between Zainab and Emeka (only if they've matched and it's empty).
  const chat = await prisma.conversation.findFirst({
    where: { status: 'OPEN', AND: [{ members: { some: { userId: ids.get('Yosola')! } } }, { members: { some: { userId: ids.get('Uncle Sam')! } } }] },
    include: { _count: { select: { messages: true } } },
  });
  if (chat && chat._count.messages === 0) {
    const H = 3_600_000;
    const lines: [string, string, number][] = [
      ['Uncle Sam', 'Hi Yosola! Lolade has told me a lot about you 😄', 26],
      ['Yosola', 'Haha all good things I hope! Hi Uncle Sam', 25.5],
      ['Uncle Sam', 'Only good things. She says you know the best brunch spots in Lekki', 25],
      ['Yosola', 'Guilty. Are you a brunch person or a jollof person?', 24.8],
      ['Uncle Sam', 'Jollof, always. But I can be converted', 3],
      ['Uncle Sam', 'Free this Saturday?', 2.9],
    ];
    for (const [from, text, ago] of lines) {
      await prisma.message.create({
        data: { conversationId: chat.id, senderId: ids.get(from)!, bodyEncrypted: crypto.encrypt(text), createdAt: new Date(now.getTime() - ago * H) },
      });
    }
    await prisma.conversation.update({ where: { id: chat.id }, data: { lastMessageAt: new Date(now.getTime() - 2.9 * H) } });
    // Zainab hasn't seen Emeka's last two; Emeka has read everything of hers.
    await prisma.conversationMember.updateMany({ where: { conversationId: chat.id, userId: ids.get('Yosola')! }, data: { lastReadAt: new Date(now.getTime() - 24 * H) } });
    await prisma.conversationMember.updateMany({ where: { conversationId: chat.id, userId: ids.get('Uncle Sam')! }, data: { lastReadAt: new Date(now.getTime() - 2.9 * H) } });
  }

  // Kemisola has offered Zainab a Spotlight; it waits for Zainab to agree.
  const bookClub = circleIds.get('kemisola.demo@example.com')!;
  const zainab = ids.get('Yosola')!;
  const offered = await prisma.spotlight.count({ where: { circleId: bookClub, seekerId: zainab, status: 'PROPOSED' } });
  if (!offered) {
    await prisma.spotlight.create({
      data: { circleId: bookClub, seekerId: zainab, status: 'PROPOSED', expiresAt: new Date(now.getTime() + 3 * 86_400_000) },
    });
  }
  return demoMembers.length + demoRecommenders.length;
}

main()
  .catch((e: unknown) => {
    process.stderr.write(`Seed failed: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
