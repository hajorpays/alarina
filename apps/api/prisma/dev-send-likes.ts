/**
 * DEVELOPMENT ONLY. Gives the fictional seed singles some prompt answers (ADR 0046) and has a few
 * who fit you send you a like with a comment, so you can see likes arrive. Refuses production.
 * Usage: ts-node --transpile-only prisma/dev-send-likes.ts [email]
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { APP_CONFIG, loadConfig, type AppConfig } from '../src/config/env';
import { CryptoService } from '../src/crypto/crypto.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { CirclesService } from '../src/circles/circles.service';
import { NotificationsService } from '../src/notifications/notifications.service';

const PROMPTS: Record<string, [string, string][]> = {
  Tunde: [['IDEAL_SUNDAY', 'Church, then jollof and a Premier League match'], ['GREEN_FLAG', 'You laugh at your own jokes too']],
  Emeka: [['THIS_YEAR', 'Finally play one full song on the sax'], ['ASK_ME', 'Why I left banking for a startup']],
  Dayo: [['FIRST_DATE', 'A gallery in the afternoon, suya after'], ['SIMPLE_JOY', 'Golden hour on the Third Mainland Bridge']],
  Segun: [['IDEAL_SUNDAY', 'Service, family lunch, then the beach'], ['NON_NEGOTIABLE', 'Kindness to people who can’t do anything for you']],
  Femi: [['GET_ALONG', 'You’ll dance with me at an owambe'], ['FRIENDS_SAY', 'The one who always remembers birthdays']],
  Ayo: [['LOVE_LANGUAGE', 'A playlist made just for you'], ['JOLLOF', 'My mum. Mine comes a close second']],
  Chidi: [['FAMILY', 'Sunday calls with my parents, no matter what'], ['ASK_ME', 'Arsenal. Actually, maybe don’t']],
  Zainab: [['IDEAL_SUNDAY', 'Brunch, a long walk and a new playlist'], ['GREEN_FLAG', 'You ask good questions']],
  Amara: [['JOLLOF', 'Me. Come and taste it'], ['FRIENDS_SAY', 'Loud, loyal and always on time']],
  Ify: [['FAMILY', 'Five nephews who think I’m the fun aunty'], ['IDEAL_SUNDAY', 'Choir, then a long lunch']],
  Tolu: [['THIS_YEAR', 'Country number fifteen'], ['FIRST_DATE', 'A food market and good conversation']],
  Kemi: [['SIMPLE_JOY', 'A 6am run before Lagos wakes up'], ['GREEN_FLAG', 'You keep your word']],
  Adanna: [['ASK_ME', 'How to wear Ankara on a Monday'], ['LOVE_LANGUAGE', 'Quality time, phones down']],
  Nneka: [['ASK_ME', 'The best suya in every city'], ['GET_ALONG', 'You have a book recommendation ready']],
  Bisi: [['SIMPLE_JOY', 'The smell of the first batch of the morning'], ['NON_NEGOTIABLE', 'Faith and honesty']],
  Ada: [['FIRST_DATE', 'Live music, then a walk on the beach'], ['FRIENDS_SAY', 'Terrible at goodbyes, great at hellos']],
};
const COMMENTS = ['Your smile in this one!', 'Okay, I need to hear the story behind this', 'This made me smile. Coffee sometime?'];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(loadConfig()), { logger: ['error'] });
  const config = app.get<AppConfig>(APP_CONFIG, { strict: false });
  if (config.isProduction) throw new Error('Refusing to run in production.');
  const prisma = app.get(PrismaService);
  const crypto = app.get(CryptoService);
  const circles = app.get(CirclesService);
  const emailOf = (u: { emailEncrypted: string | null }) => (u.emailEncrypted ? crypto.decrypt(u.emailEncrypted) : '');

  // Prompts for the seed singles.
  const seedUsers = await prisma.user.findMany({ where: { preferredName: { in: Object.keys(PROMPTS) } }, select: { id: true, preferredName: true, emailEncrypted: true, participantProfile: { select: { userId: true } } } });
  const seeds = seedUsers.filter((u) => emailOf(u).endsWith('@example.com') && u.participantProfile);
  for (const u of seeds) {
    await prisma.profilePrompt.deleteMany({ where: { userId: u.id } });
    await prisma.profilePrompt.createMany({ data: PROMPTS[u.preferredName!]!.map(([prompt, answer], position) => ({ userId: u.id, prompt, answer, position })) });
  }

  // You: the most recently signed-in member whose email isn't a fictional example.com address.
  const recent = await prisma.session.findMany({ orderBy: { createdAt: 'desc' }, take: 50, select: { user: { select: { id: true, preferredName: true, emailEncrypted: true, participantProfile: { select: { status: true } } } } } });
  // Pass an email to pick the account (e.g. amara.demo@example.com); otherwise your newest own one.
  const wanted = process.argv[2]?.toLowerCase();
  const me = wanted
    ? recent.map((s) => s.user).find((u) => emailOf(u) === wanted) ??
      (await prisma.user.findFirst({ where: { emailHash: crypto.lookupHash(wanted) }, select: { id: true, preferredName: true, emailEncrypted: true, participantProfile: { select: { status: true } } } }))
    : recent.map((s) => s.user).find((u) => u.participantProfile?.status === 'ACTIVE' && !emailOf(u).endsWith('@example.com'));
  if (!me) throw new Error('No signed-in member account of yours found.');
  const myPrompt = await prisma.profilePrompt.findFirst({ where: { userId: me.id }, orderBy: { position: 'asc' } });

  // Seed singles who fit you on every rule, who haven't already liked you or been answered.
  const fits = await (circles as unknown as { eligibleFor: (db: unknown, a: string, ids: string[], now: Date) => Promise<string[]> }).eligibleFor(prisma, me.id, seeds.map((s) => s.id), new Date());
  const now = new Date();
  const sent: string[] = [];
  for (const s of seeds.filter((x) => fits.includes(x.id))) {
    if (sent.length >= 3) break;
    const exists = await prisma.interest.findFirst({ where: { OR: [{ fromId: s.id, toId: me.id }, { fromId: me.id, toId: s.id }] } });
    if (exists) continue;
    const onPrompt = sent.length === 1 && myPrompt;
    const comment = onPrompt ? 'Okay, now I have to know more about this' : COMMENTS[sent.length]!;
    const i = await prisma.interest.create({
      data: {
        fromId: s.id,
        toId: me.id,
        circleId: null,
        source: 'OPEN',
        status: 'PENDING',
        expiresAt: new Date(now.getTime() + config.circles.interestTtlDays * 86_400_000),
        likedTarget: onPrompt ? `prompt:${myPrompt.prompt}` : 'photo:0',
        commentEncrypted: crypto.encrypt(comment),
      },
    });
    await app.get(NotificationsService).record(prisma, [me.id], 'INTEREST_RECEIVED', i.id);
    sent.push(`${s.preferredName} <${emailOf(s)}>`);
  }
  process.stdout.write(`Prompts added for ${seeds.length} seed singles.\nYou: ${me.preferredName}\nLikes sent from: ${sent.join(', ') || 'nobody (no seed single fits you who hasn’t already liked or been answered)'}\n`);
  await app.close();
}

void main().catch((e) => {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exit(1);
});
