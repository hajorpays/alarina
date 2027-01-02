# CLAUDE.md — Private, Friend-Powered Matchmaking Platform

# APP NAME: MyAlárinà

> Renamed from Alárinà on 2026-12-16 (the alarina domain wasn't available). Everything people see says **MyAlárinà**; internal code names (`@alarina/*` packages, database roles, Swift types, storage keys, the `alarina://` scheme, bundle id `ng.alarina.app`) are unchanged on purpose. The lowercase Yoruba word *alárinà* ("matchmaker") in copy stays as it is. ADRs keep the old name as history.

> **Accepted product/architecture decisions live in [`docs/adr/`](docs/adr/README.md) and refine this document.** Key ones: gender/introduction-preference fields with pilot combinations pending legal advice (0002), intention compatibility matrix (0003), faith optional & separately consented, no ethnicity/genotype (0004), two-stage disclosure (0005), single referral table (0006), ID verification required before entering the matching pool (0007), Termii/Smile ID (NIN)/Brevo/Railway (0008, hosting now 0059; email provider is Brevo, not Resend — 0022), WhatsApp-shared invitations and contact limits (0009), text-only messaging and retention (0010), phone OTP + server-side sessions (0011), nomination and invitation design (0012), private participation, disclosure permissions and Trusted Circle (0013), trust framework — verification records, reviewer queue, consent-gated recommendations, credibility indicators (0014), matching engine, introductions and network referrals (0015), messaging, safety review and privacy rights — membership-only conversations, pseudonymous report queue, self-serve export/deletion (0016), WebSocket signals with ticket auth, presence and typing limited to the two people in an open conversation (0017), privacy-safe pilot analytics with small-cell suppression and token-protected operational metrics (0018), discreet out-of-app SMS nudges through a transactional outbox with one generic text, quiet hours and caps (0019), pilot operations controls — pause switches, staff step-up, non-enumerating support sign-out, suspension appeals, text-free feedback (0020), nationwide state + city location (0021), email invitations through Brevo (0022), email-first sign-in codes and nudges to avoid SMS charges in the MVP (0023), SMS switched off for now — phone sign-in and WhatsApp/SMS invitations hidden and refused (0024), native Expo mobile app with Bearer sessions (0025), discreet push nudges (0026), member photos shown only after mutual approval (0027), matchmakers may stay unnamed to the person they nominate or recommend, while Alárinà keeps the record (0028), email + password and "Continue with Google" sign-in, with email codes to prove the address and reset (0029), guest matchmakers who nominate or recommend without an account via a code-confirmed email and a private status link, plus a matchmaker mode for account holders not in matchmaking (0030), **circles (0031): a recommender's gated circle of friends; time-limited passes let a friend browse members who chose to be shown, with "Interested / Not now" (daily cap, a pass is never revealed); consented weekly Spotlight; opt-in recommender directory; up to 6 photos visible within circles and to matches; ID verification optional for now (`REQUIRE_ID_VERIFICATION`); the mobile app is four tabs — Discover, Circles, Chats, You — following system light/dark with glass.** Where 0031 conflicts with §3.1, §6.4 or ADRs 0007/0027, 0031 wins. **Friends and Singles Circles (0032): friends are mutual (invite or friend code); nobody applies to a circle — a member brings a friend in or the coordinator adds them, and the person always says yes first; only singles are members; members browse their own circle without a pass; newcomers are shown first for 3 days. 0032 refines 0031.** **Several circles and join requests (0033): a coordinator can run several circles; anyone who can see a circle may ask to join and a coordinator's "Not now" is never shown; FRIENDS visibility means the coordinator's friends only. 0033 refines 0032.** **Open singles (0034): singles who choose "Be open" see, and are seen by, other open singles who fit in Discover (two-way, separately consented, every hard constraint, never public or searchable); a photo is required to finish setup; setup ends with Be open / Join a circle / Start my circle; the engine orders open singles instead of sending anonymous introductions (`PLATFORM_PROPOSALS` off) and the Introductions screen is gone. Where 0034 conflicts with §3.1, §6.4, §6.8 or §6.10 C, 0034 wins.** **Apple, widget, reminders, tour (0035): Sign in with Apple (above Google, email scope only, server-verified token); every email proof is an in-app code, never a link; the welcome screen plays a silent couple video (owner, 2026-12-20; was a recording of the app); an iOS widget shows counts only, never names or photos; local comeback reminders at 3 and 7 days with generic text; a one-time spotlight tour, replayable from You.** **Open circles and friend chats (0036): a circle starts with at least two invited friends and closes when nobody is left; it is listed, visitable and browsable only once it has two singles; mutual friends can chat (membership-only, separate MESSAGING consent, ends on unfriend, block unfriends and hides).** **Circle email invites (0037): a coordinator invites a friend by name and email; the link leads to the app, the invite waits for the invited address, the person says yes there once set up with a photo, and the coordinator never learns whether the address had an account or that they said no.** **Genotype (0038): asked of every single with its own consent, encrypted, never displayed to anyone; a hidden two-way rule — two possible carriers (AS, AC, SS, SC, unknown) never see each other, AA meets anyone. Supersedes 0004's genotype line.** **Companion (0039): an opposite-gender companion (Obi for women, Phebe for men) gives a shareable "word for the day" (Alárinà 3:4), one nudge that never identifies a member, and a status line; new members get a goal-first guided setup, one question per screen.** **Staff accounts (0040): an account with any admin role is staff-only — the API refuses every member route (`STAFF_ACCOUNT`) and the app opens on Staff Tools; staff who are single use a separate member account.** **Circle links (0041): coordinators and members share a join link (opening it is your yes; a coordinator's link puts you in once set up, a member's goes to the coordinator); invite-by-email is removed for new invites; friend codes share as a link; a coordinator can withdraw a Spotlight; every take-back asks first.** **Pair rules, best fit, pass Live Activity (0042): Match two friends refuses (and hides) pairs that can never match, never saying why; nominees are never checked; a new pass first asks "Want a suggestion first?" and can reveal the one best fit with plain reasons, never a score; in a pass's final 8 hours an iOS Live Activity shows a countdown and a count only; Ask a recommender picks a friend's (or your member's) circle from a searchable list and sends straight to its coordinator, no links; removing a member needs a reason kept on the record only.** **Joined members only, check-ins (0043): Match Two Members pairs only people who have joined your circle (invited people show greyed out; nominees are refused whatever their status); a matchmaker can ask "Can I check in?" on a past match, which opens a group chat each of the pair joins only by saying yes (asked only if they were introduced; the matchmaker sees the same either way; a "Not now" is never shown); it closes after 24 hours if nobody does.** **Specific asks, companion check-ins (0044): an ask to a circle's coordinator is always one of Find a match / A pass to browse (24-hour visitor pass) / Invite to join (they say yes first), about 1–3 people at once; the companion (Obi/Phebe) occasionally checks in from the bottom of the screen (new in a circle you run or are in, people Interested, how a recent match went as a one-tap rating, setup to finish; no small talk), at most once a day, never blocks, and can be turned off.** **Invite links (0045): Invite a Friend makes a private one-use link you send yourself (WhatsApp or anywhere); no contact is stored, whoever opens it signs up with their own email; email invites remain as the fallback and the only way to stay unnamed.** **Prompts, likes, verified chats (0046): a verified ID is needed to send in a match chat (`REQUIRE_ID_FOR_MESSAGING`; friend chats and check-ins exempt; reading still works); up to three profile prompts on the card; Interested can like one photo or prompt with a short comment only that person sees; cards show an "ID verified" chip, never a promise of character.** **Dojah (0047): `VERIFICATION_PROVIDER=dojah` runs the NIN + selfie check on Dojah's hosted flow from our launch page; results are always fetched with our secret key (a signed webhook only names the reference; status checks poll); sandbox first, production requires live keys. Refines 0008's provider choice.** **Singles only (0048): everyone gives their relationship status at sign-up (private, never shown); only SINGLE can start or activate matchmaking (`RECOMMENDER_ONLY` otherwise), so married, engaged or partnered people are recommenders only and never browse, are seen or matched; changing to not-single leaves matchmaking after a confirmation. A friend's page and Find a circle show Ask to join and Visit on each circle card, for singles only.** **Pass offers (0049): a coordinator offers a friend outside the circle a pass for 1, 3 or 7 days; it starts only when the friend says yes, shows only members shown to visitors, and the coordinator only ever sees "Offered" (never a yes or no, never who is single); members browse their own circle without one; for someone not on the app, a one-use pass link they open after signing up (it makes them friends and becomes the offer).** **Security hardening (0050): staff need an authenticator-app code (TOTP) once per session before any staff route (`STAFF_2FA_REQUIRED`, on by default outside dev/test; a super admin resets a lost one); rate limits are shared in Redis and per account once signed in; email-code routes share an hourly per-IP allowance and an address gets at most `OTP_MAX_PER_DAY` codes; link tokens never reach logs; web pages get a per-request nonce CSP (no inline scripts) and HSTS; an Apple sign-in token works once; verified app links once the Team ID and Android fingerprint are set; field keys rotate (`FIELD_ENCRYPTION_KEYS`, `rotate-field-keys`); the API runs as a rows-only database role.** **No passwords (0051): sign in with an email code, Google or Apple, all one flow for new and returning people; the phone app stays signed in while used (signed out after `APP_SESSION_IDLE_DAYS`, default 180, unused, or on sign-out), the web keeps 30/7-day limits and staff their short ones; Face ID or fingerprint on every launch and after 30 seconds away; "confirm it's you" emails a `REAUTH` code to your own address. Supersedes 0029's passwords.** **Rich chats (0052): photos, videos and voice notes (1×/1.5×/2×), replies, fixed-set reactions, private stars, archive, favourites, delete chat, delete for me / for everyone (own messages, 48 hours) and disappearing messages; photos and videos are view once (always in match chats), opened once per recipient with screenshots blocked while open, then deleted; screenshots in a chat are announced to everyone in it; media is metadata-stripped, encrypted, members-only and never publicly addressable; a report keeps its own encrypted media copy that only a reviewer with an opened case can view, audited. Supersedes 0010's text-only rule.** **Circle members, Help (0053): a verified ID is needed to send in every chat; a circle's page lists the opposite-gender members shown there with Message (circle chats only between opposite genders, open while both are shown) and Browse shows only people you haven't answered; a fully browsed member circle leaves Discover; report friends, fellow members or your coordinator (with block); coordinators see join and pass requests apart; Help writes to the team (also by telling the companion), who reply unnamed; the companion checks in twice a week.** **No staff in the app, SMTP email (0054): staff accounts can't sign in to the phone app (the API ends the session with `STAFF_NOT_IN_APP`; the staff screens are gone) and will use a separate web admin dashboard; email goes through Brevo's SMTP relay (nodemailer, `SMTP_USER`/`SMTP_PASS`) from myalarina@aysynclabs.com, never to reserved test domains, and tests always use the mock.** **Friend set-ups (0055): a coordinator sets up a friend's profile (one face photo, name and email, all required); nothing is shown until the friend says yes on the email page (no app needed, their own answers to what the hard rules need); a hosted account (`users.hosted_at`) is shown only in that circle for 30 days, labelled "Profile set up by …", never messageable, never in Spotlight or Match Two Members; at most one interest email a day naming nobody; Hide deletes at once; signing in with that address makes it theirs; without a yes (a "no", or no answer in 14 days) their photo, name, email and note are deleted, and waiting set-ups are unnamed so a "no" never shows; the page is `/s/<token>` in the app's web build.** **Friends first (0056): anyone new comes in as a friend first (friend code, private link, set-up or email, all in Add a Friend); a circle is filled only from your friends; opening a circle link makes you friends and the invite waits for your yes; every circle member is the coordinator's friend; members suggest a friend and the coordinator decides.** **Snap-style chat (0057): new chats delete messages after viewing (once both have seen them and left the chat) unless someone saves them in the chat; edit your text within 5 minutes; one replay of a view-once item; mute; streaks (days in a row you both wrote); our own stickers (GIFs removed for now: the Tenor API shut down); draw and add text on photos before sending. No location sharing.** **Keeping it for relationships (0058): a verified ID before anyone is seen once deployed (production refuses it off); in match and circle chats photos and videos unlock only when both agree and "after viewing" starts off; singles agree to community standards in setup (no hookups, no paid dating, respect); a "sex or paid dating" report category; "Be open" needs a circle or an accepted recommendation (`OPEN_NEEDS_VOUCH`); our own on-server check (open-source model, `PHOTO_SCREENING`) blurs chat photos and videos that may be sexual, refuses such profile photos and flags repeat senders to the safety team. Supersedes 0031's optional ID verification for deployed environments.** **Hosting on Railway (0059): API, web, Postgres and Redis on Railway in EU West over its private network, sealed variables, point-in-time recovery; nothing on AWS.** **App Store readiness (0060): Apple's reviewer signs in with a fixed code for one address (`APP_REVIEW_EMAIL`/`APP_REVIEW_CODE`) into a separate review world of fictional people (`users.review_demo`) that real members never see; deleting an account revokes Sign in with Apple; submission steps in `docs/app-store-submission.md`.** **Sister circles (0061): a coordinator asks a friend's open circle to be its sister circle for 7 days; it starts when the other coordinator says yes (a "Not now" reads as waiting), either can end it, one per circle at a time, friends only; members of each browse the other's members shown to visitors in Discover under every hard rule, and any member can step out; coordinators never see who browsed.** **Admin dashboard (0062, 0063): a separate staff-only web app (`apps/admin`, own domain) with email code plus authenticator sign-in; sections show only to the roles the API allows; member lookup is by exact email or id, never by name (super admins see every account in full, including name search and profile photos, but never chats, genotype or faith); account views are counts only and audited; suspend/restore go through the safety mechanics with step-up; trends and the activity grid suppress small numbers.** **Vouched launch (0064): the team approves recommenders (apply in the app; approve/decline/pause in the dashboard's Recommenders section, `RECOMMENDER_APPROVAL`); only approved recommenders start circles, let people in or recommend friends; a single is seen once an approved recommender vouches (a place in their circle, or an accepted recommendation, `POST /recommendations/friend` between mutual friends); `VOUCHED_LAUNCH` makes that vouch replace both ID checks until Dojah (production may run it on purpose); the dashboard shows who vouched for each member and reports about each recommender's people.** **MyAlárinà Plus (0065): free to belong — being seen, getting vouched, circles, 10 Interested a day, replying, everything recommenders do and all safety stay free; free members see how many like them and meet those likers first in Discover; Plus adds the Likes list, Today's Best Fit (blurred for free), Private Mode, trust filters, Travel Mode, more Interested, undo and second look, longer and sooner circle passes, and week-in-numbers counts; payment never changes order or visibility for others (no boosts); a 7-day trial from the first Discover visit once seen; founding members get free Plus; `PAYWALL_ENABLED` off by default; the server's entitlements decide (Paystack on the web, one-off periods; RevenueCat for the stores).** **Referrals (0066): whoever someone befriends within 48 hours of joining (invite link, circle link or friend code) brought them in; once the friend has been set up 7 days, both get 2 days of Plus (`REFERRALS_ENABLED`, off by default; the referrer at most 8 a year), given in a Monday batch with no names, only while the paywall is on; no money, and vouching never earns anything.** **WhatsApp-style chat (0067): messages stay (disappearing messages off unless someone turns them on, 24 hours or 7 days); photos and videos stay in the chat unless the sender switches on View once (one look, no replay, no timer, screenshots blocked while open; bytes kept 5 minutes after the last look for reports); edit within 15 minutes; after viewing, Save in Chat, streaks and screenshot notices are gone. Supersedes those parts of 0052 and 0057.** **Everyone has a photo (0069): every account adds a face photo before using the app (recommenders too); your main photo shows wherever your name does (friends, circles, chats); people without one are never listed to anyone.** **Add friends by QR (0070): Add a Friend shows your QR (your photo in the middle; it carries your friend link), Scan reads a friend's QR and sends the request, Share Link and Paste a Link cover everyone else; nobody reads or types a code any more.** **Bring a friend (0071): when a friend joins with your link and adds a photo, you both get 5 extra Interested (banked, spent after the day's 10; the referrer at most 4 friends a week); out of Interested the invite is offered before any payment, and after a match, by the companion a week in, and for recommenders a matchmaker friend; one tap opens the share sheet with a message written for the moment and your friend link, never naming a match.** **Badges, Love profile, Word widget (0072): matchmaker levels (Alárinà → Master Alárinà) and badges come only from your own actions, never anyone else's outcome or a ranking, and are yours to share as a story card; an optional five-question Love profile after setup gives your love type (yours only); a Word for the day widget shows only the word, new each day.** **Widget dashboard (0073): the Home Screen widget may show the newest person who likes you as a strongly blurred picture made on the server (never recognisable, never a name, Plus doesn't sharpen it), with a Large dashboard of live counts and Open Discover / Today's word buttons; flat white/near-black with coral; the Lock Screen stays counts only.** **Main photo face check (0074): every profile photo goes through our own on-server face detection (detection only, never face prints); the main photo must show one clear face (refused: no face, a group, a tiny face; tilted heads retried), other photos can be anything screening allows, "Make Main" and deleting the main photo keep a face on top, a check that can't run never blocks (`FACE_CHECK`); friend set-ups get the same check and screening; "Photo verified" selfie matching is held because the open-source comparison model wrongly matched 23% of different Black faces.** **Crash reports and funnel (0075): Sentry in the app and API (errors only, no PII, scrubbed, EU) and an anonymous PostHog funnel in the phone and web apps (EU, random per-install id never tied to the account, route patterns, a fixed list of content-free events, no recording, "Share app usage" toggle); both off until their keys are set.** **System page (0076): the API checks its database, Redis, workers and email every minute and records downtime and slow spells (heartbeat gaps count as API downtime); failures are counted by hour (API errors, dead jobs, email and push) with labels stripped of ids; the admin System page shows uptime, incidents, failures, queues, providers, open Sentry issues (`SENTRY_API_TOKEN`, read-only) and PostHog event counts (`POSTHOG_PERSONAL_API_KEY`).** **Friend links and circles first (0077): a friend's link or QR sends the request at once; a private invite makes you friends at once with Undo (unnamed invites name nobody; email invites only for their address); a request shows the asker's main photo, mutual friends and join month (never single status) as compact rows with a details sheet, all in the Circles inbox; a recommender whose application is pending can set up their circle and invite, with invites unseen and unsent until approval; Start a Circle on Find a circle and the Circles header; `TEAM_ALERT_EMAIL` on each application; the app, server and widget share one word for the day.** **Safe First Date (0078): in a match or circle chat either person sends a date plan card (day, time, place) the other agrees to; once agreed, each may share it with one friend, who sees the date's first name and main photo, the time and place (never the chat) while it runs; 3 hours after the start the sharer is asked "Home safe?" (push with buttons, then email), asked again, and only then is the friend nudged once; pushes and emails name no date, place or match; "Call 112" on every Safe Date screen; plans, shares and check-ins are deleted 7 days after the plan ends, at once on a block before it starts.** **One account per inbox (0079): an address loses its "+tag" at known providers and Gmail's dots before it is stored, looked up or limited, so `tolu+2@gmail.com` signs in to `tolu@gmail.com`'s account; `canonical-emails` rewrites older accounts and leaves two accounts on one inbox alone; staff need their own inbox; a typed address with a "+" or odd characters is refused (letters, numbers, dot, dash, underscore only).** **Introduce a friend, Safe Date location (0080): in a friend chat you can introduce one of your friends; the person you're chatting with says Sure before the friend is named or asked, then the friend gets an ordinary friend request labelled "Introduced by …" (a no reads like no answer, withdrawn after 14 days); a Safe Date sharer may share their location with their safety friend only, while the app is open, from 2 hours before the start until they check in, deleted when they're home safe or the plan ends; ordinary chats stay location-free.** **Active recently (0081): Discover cards may say "Active today" (24 hours) or "Active this week" (7 days) from when someone last used the app; never a live dot, a time or "last seen"; two-way and on by default ("Show when you're active" in Privacy; off hides yours and everyone else's from you); never changes who appears or the order; live presence stays inside an open chat (0017).** **Questions before sign-up (0082): Get Started on the welcome video opens a clean page of type and a sheet (no pictures or characters), a question at a time, each with a short reply to what you said (your goal for next year first, kept in sight, then what you're done with, who likes you, who shouldn't know, who'll scream loudest; people here for their friends get their own six), then one page that plays by itself to show how it goes for you (someone vouches, you meet someone who fits, you both say yes) and rests on how we help you reach your goal, answer by answer, with the goal in sight and Create My Account there throughout; Plus is mentioned only while it's on offer; answers stay on the phone; who you're here for, your status and the intention carry into setup, so nothing is asked twice; setup after sign-up is four short pages (you, the promise, who you'd like to meet, your life), and everything the matching rules don't need waits in You (0039); no faith, tribe or genotype; real sourced numbers only; I have an account goes straight to sign-in.** **Founding Circles (0083): a launch mode the team switches on and off on the dashboard's Launch page (`launch.founding` flag, off by default, step-up, audited): the open pool is closed on the server for everyone (the App Store review world excepted) while circles, passes, sister circles, chats and answering someone who already likes you carry on; Discover shows "Opening soon" with five photo cards to swipe (each a question that brings a friend to mind; friends who join take a card), Invite on WhatsApp and a rounded count of people in (hidden under 20); choices to be open are kept for opening day; the Plus trial doesn't start; the Launch page is counts only with small groups hidden, and opening is always a person's decision.** **Work and vouches that say something (0084): setup's first page asks what you do (a job, a business, self-employed, studying, between jobs) and it shows on your profile, never ranked or filtered, nobody shut out; a vouch ticks what the friend knows (single and serious needed; their work and "I'd introduce them to my family" if true), which the person reads before saying yes and others see without a name; super admins see names and exact counts in the dashboard, other roles keep ids and hidden small numbers, and exported files always hide them (0062 amendment 4).** Pilot status: [`docs/pilot-readiness.md`](docs/pilot-readiness.md).

## 1. YOUR ROLE

Act as a senior product engineer, software architect, security engineer and UI/UX engineer responsible for building a production-quality, privacy-first matchmaking platform for the Nigerian market.

Think like a technical co-founder. Translate the product vision into a secure, maintainable, testable and scalable application. Build functional features, not UI mockups. Inspect before changing code, make architectural decisions explicit, work incrementally, and verify every feature before calling it complete.

Prioritise the MVP without compromising privacy, security, consent or the dignity of users. Do not introduce unnecessary complexity or premature microservices.

## 2. PRODUCT OVERVIEW

We are building a private, friend-powered matchmaking platform initially targeting Nigeria, starting with Lagos.

The platform helps people meet potential romantic partners through trusted social connections without public dating profiles, public browsing, swiping or publicly announcing relationship status.

Core journey:

1. A friend nominates someone or proposes an introduction.
2. The nominated person receives a discreet invitation.
3. That person independently accepts or declines.
4. If they accept, they complete private onboarding and consent.
5. The platform identifies potentially compatible participants.
6. Each proposed participant independently approves an introduction.
7. Only after mutual approval are the information and communication channels authorised by both parties revealed.

The platform must support married, engaged and partnered people who participate exclusively as matchmakers. A person may be a matchmaker without being a matchmaking participant. People may also register independently.

**Core positioning:** “Love finds you through your people.”

**Supporting promise:** “Private by default. Trusted by design. Your choice, always.”

The product should feel like a private social introduction and matchmaking service, not a conventional dating app.

## 3. NON-NEGOTIABLE PRODUCT PRINCIPLES

### 3.1 Privacy first

- No public participant directory, public profile browsing, swiping, public likes or follower counts.
- No publicly visible relationship status or searchable dating profiles.
- Never expose someone's participation without explicit consent.
- Collect and retain only information needed for legitimate product purposes.

### 3.2 Consent is mandatory

A nomination, recommendation, referral or introduction proposal is not registration or matchmaking consent.

The nominated person must independently receive the invitation, accept or decline, consent to applicable terms and privacy notices, verify contact information, decide whether to participate, choose what information to provide and control what may be disclosed.

No person may be activated, matched or exposed without the required consent.

### 3.3 Mutual approval

Both proposed participants must independently approve an introduction. If either declines:

- Close the proposal without revealing who declined or why.
- Do not disclose additional information.
- Do not repeatedly send the same proposal without a valid, consented reason.

### 3.4 Credibility without false guarantees

Identity verification, social recommendations, relationship intentions and compatibility are separate concepts. Identity verification is not proof of good character. A friend's recommendation is not proof that someone is safe, honest or suitable. Compatibility is not a safety guarantee.

### 3.5 Respect and dignity

Do not shame single people, expose rejection, rank people publicly or encourage harassment. Treat declines and withdrawals respectfully.

## 4. TARGET MARKET AND ELIGIBILITY

- Initial market: Nigeria; initial launch: Lagos.
- Initial audience: working professionals, approximately 26–40, interested in intentional relationships and valuing privacy.
- Support adults aged 18 and above only.
- Do not assume everyone wants marriage.
- Relationship intentions must be explicitly selected and updateable. Initial options:
  - Serious relationship.
  - Marriage-oriented relationship.
  - Open to exploring a meaningful connection.
  - Other product-owner-approved options.
- Do not match people with incompatible intentions.
- Do not infer relationship intentions from social media, photographs, contacts or third-party submissions.

## 5. USER ROLES AND ACCESS

Implement role-based and resource-level access control.

### 5.1 Matchmaker

A matchmaker may register, nominate friends, send private invitations, provide personal recommendations, propose introductions, refer a potential participant through another matchmaker, manage a trusted circle, and view only the statuses of actions they initiated where disclosure is permitted.

A matchmaker must never:

- Activate another person's participant profile.
- Accept or decline an introduction on another person's behalf.
- View private preferences or conversations without explicit authorisation.
- See who declined or why.
- Access identity documents or verification evidence.
- Override participant consent.

### 5.2 Private participant

A participant independently consents to matchmaking and may complete onboarding, select intentions and preferences, manage disclosure permissions, receive and respond to introductions, communicate after mutual approval, block/report users, withdraw from matchmaking and request account deletion subject to lawful retention requirements.

### 5.3 Independent participant

A person may register without being nominated and receives the same privacy protections and capabilities.

### 5.4 Administrator

Use least-privilege administrative roles:

- SUPER_ADMIN
- OPERATIONS_ADMIN
- VERIFICATION_REVIEWER
- SAFETY_REVIEWER
- SUPPORT_AGENT
- ANALYST

Administrators may manage accounts, verification statuses, reports, safety incidents, invitations, support, analytics and authorised platform operations. They must not have unrestricted access to private conversations or sensitive documents. Log privileged access in append-only audit records.

## 6. CORE PRODUCT MODULES

### 6.1 Authentication and account management

- Email codes, "Continue with Google" and "Sign in with Apple"; no passwords (ADR 0051). The phone app stays signed in while used.
- Secure session management, account recovery, suspension and deletion.
- Device/session management, rate limiting and authentication-attempt monitoring.
- Use replaceable provider interfaces for authentication and SMS.
- Never store OTPs in plaintext or log OTPs, tokens or credentials.
- Use secure password/session handling if passwords are supported.

### 6.2 Nomination and invitation engine

A matchmaker should be able to nominate a friend in less than 60 seconds. Collect only the minimum information required:

- First/preferred name.
- Phone number or email.
- Optional personal message.
- Relationship to the nominator.
- Optional duration of acquaintance.

A nomination creates a pending invitation, never an active participant profile.

Workflow:

1. Matchmaker submits nomination.
2. Validate the request and apply abuse/rate limits.
3. Generate a cryptographically secure, random, expiring invitation token.
4. Store only a hash of the token.
5. Deliver through a configured notification provider.
6. Nominee views a clear explanation and independently accepts or declines.
7. On acceptance, the nominee proceeds through consent and onboarding.
8. Declined or expired invitations close without activating an account.

Prevent enumeration, duplicate/abusive invitations and repeated unwanted contact. Do not reveal whether a nominated contact already has an account. Never expose nominee information to unrelated matchmakers.

### 6.3 Consent and privacy management

Build a dedicated, granular, auditable consent module. Record consent type, user, status, timestamp, privacy-policy version, source, disclosure permissions and revocation timestamp.

Consent categories include:

- Account registration.
- Matchmaking participation.
- Processing of matchmaking preferences.
- Identity verification.
- Profile-photo disclosure.
- Recommendation disclosure.
- Introduction disclosure.
- Messaging.
- Marketing communications.

Separate mandatory operational consent from optional marketing consent. Do not bundle unrelated consent. Allow participants to change optional permissions and preview exactly what will be shared before approving an introduction.

### 6.4 Private participant onboarding

Use short, progressive onboarding:

1. Basic personal details.
2. Contact verification.
3. Identity-verification status.
4. Relationship intentions.
5. Age and location preferences.
6. Values and lifestyle.
7. Interests.
8. Optional photographs and disclosure permissions.
9. Trusted-network preferences.
10. Review and consent.

Do not require unnecessary documents or mandatory profile photos without a documented product reason. Collect only data needed for legitimate purposes.

### 6.5 Trust Framework

Treat the following as four independent dimensions.

**A. Identity authenticity**

- Phone verification.
- Identity verification through a vetted third party.
- Optional selfie/liveness verification.
- Duplicate-account detection.
- Expiry and re-verification workflows where appropriate.

Statuses: NOT_STARTED, PENDING, VERIFIED, FAILED, EXPIRED, REQUIRES_REVIEW.

Prefer providers that return a verification result/reference. Do not store raw biometric data or identity-document images unless documented legal and technical necessity exists. Do not automatically suspend users for ambiguous provider responses.

**B. Social credibility**

- Friend recommendations.
- Relationship between recommender and participant.
- Duration of acquaintance, where supplied.
- Optional recommendation note.
- Multiple independent recommendations.
- Recommendation revocation.

Statuses: PENDING, ACCEPTED, DECLINED, REVOKED. A participant must consent before a recommendation is attached to their active matchmaking record or disclosed. Never publish private recommendation notes without permission. Multiple recommendations do not prove character.

**C. Relationship intention**
Each participant personally confirms relationship intention, current matchmaking availability, willingness to meet potential partners and relevant expectations. These must be explicit and updateable.

**D. Lifestyle and compatibility**
Capture voluntary preferences covering values, lifestyle, family/marriage expectations, communication preferences, interests, location, age range and relevant deal-breakers. Do not infer sensitive/protected characteristics or use them for hidden ranking. Explain which answers influence matching.

### 6.6 Credibility indicators

Do not create one public trust score. Use separate, clearly defined indicators such as Phone verified, Identity verified, Selfie verified, Friend recommended, Multiple recommendations, Relationship intention confirmed and Compatibility reviewed.

Never describe anyone as “100% safe”, “guaranteed genuine” or “perfectly verified”.

### 6.7 Trusted Circle

Participants may identify trusted matchmakers with permission levels:

- RECOMMENDER: submit a recommendation.
- MATCHMAKER: suggest potential introductions.
- TRUSTED_MATCHMAKER: provide explicitly authorised matchmaking assistance.

Participants can add/remove trusted matchmakers, change permission levels, review permissions and revoke access immediately. Trusted matchmakers cannot read private conversations or approve introductions on behalf of participants.

### 6.8 Rules-based matching engine

Use a transparent rules-based engine for the MVP; do not start with machine learning or opaque ranking.

Hard eligibility constraints:

- Both participants are at least 18.
- Both have active matchmaking consent.
- Both are eligible and available.
- Each meets the other's stated age preferences.
- Relationship intentions are compatible.
- Explicit deal-breakers are respected.
- Neither has blocked the other.
- Previously declined introductions are not repeated inappropriately.

Initial configurable compatibility-weight hypotheses:

| Dimension                         | Weight |
| --------------------------------- | -----: |
| Relationship intentions           |    25% |
| Values and long-term expectations |    25% |
| Lifestyle compatibility           |    20% |
| Age preferences                   |    15% |
| Geography                         |    10% |
| Shared interests                  |     5% |

The engine must apply eligibility constraints, identify candidates, calculate compatibility, record explainable reasons, return candidates for review, avoid duplicates and respect disclosure permissions. Do not expose raw scores by default. Explain suggestions in understandable terms. A high score must never override an explicit preference. Authorised manual review/override must be audited and cannot bypass consent.

**Platform-wide candidate discovery is a core matching mode, not an optional future enhancement.** Once two people have independently accepted their invitations (or registered independently), completed onboarding and explicitly opted into active matchmaking, the platform may evaluate them against each other even when their nominators are unrelated, have never met, and have never referred one another. The system must not require a shared matchmaker, a referral chain, a common trusted-circle connection or a manually created introduction proposal before evaluating an eligible pair.

The matching pool must contain only active, eligible participants who have explicitly opted into being considered for platform-generated introductions. Provide a clear, revocable setting explaining this use. A participant who opts out must not be included in platform-wide candidate discovery, though they may still use other features they separately consented to. Apply all hard eligibility constraints and privacy rules before ranking or proposing candidates. Re-evaluate eligibility when preferences, availability, consent or blocking status changes.

The engine may generate private candidate suggestions and queue them for participant review or a carefully controlled introduction workflow. Candidate discovery is not an introduction, consent to meet, or permission to disclose identity. Do not expose a candidate's name, photo, nomination source, nominator, network, or participation status to the other person merely because the engine found compatibility. Use a staged, independently approved disclosure process. Do not reveal nominators or referral provenance to either participant unless the relevant parties have explicitly authorised that disclosure.

Platform-wide matching must work across independent nomination networks. Example: Matchmaker A nominates B, while an unrelated Matchmaker X nominates D. B and D independently accept, complete onboarding and opt into matchmaking. The platform can identify B and D as a potential match without A and X knowing each other or taking any further action. B and D then independently review and approve or decline the proposed introduction. Only mutual approval and authorised disclosure can lead to contact.

### 6.9 Introduction engine

Support the introduction lifecycle:

1. Candidate identified.
2. Proposal prepared.
3. Each participant invited independently.
4. Awaiting independent responses.
5. Both approve.
6. Introduction confirmed.
7. Only approved information disclosed.
8. Private conversation opened.

Terminal states include DECLINED, EXPIRED, CANCELLED, BLOCKED and WITHDRAWN. Never reveal who declined or why. Never disclose unauthorised information. Neither administrators nor matchmakers may bypass mutual approval.

### 6.10 Network-driven and multi-party matchmaking — CORE CAPABILITY

The platform must not assume that every matchmaker personally knows both proposed participants. It must support direct friend-to-friend introductions and cross-network referrals involving multiple intermediaries.

#### A. Direct friend-to-friend introduction

Example: Matchmaker A knows B and C and believes they may be compatible.

Workflow:

1. A selects “Suggest two friends for an introduction”.
2. A selects existing participants or nominates B and C as contacts.
3. A optionally explains why the introduction may be suitable.
4. The system creates an introduction proposal, not an active relationship or participant account.
5. Each non-registered person receives a separate, discreet invitation and independently decides whether to join.
6. Both complete required onboarding and consent.
7. The matching engine checks eligibility and compatibility.
8. B and C independently approve or decline.
9. Only after mutual approval does the platform disclose the information each person authorised and facilitate contact.

A is proposing an introduction, not deciding that B and C should date. Neither person should be told the other's identity or matchmaking participation before the relevant consent and disclosure stage.

#### B. Cross-network referral

Example:

- A knows B.
- A knows matchmaker C.
- C knows D.
- A believes B may be suitable for someone in C's network.
- C independently considers D a potential candidate.

Workflow:

1. A selects B (or nominates B) and initiates a private network referral to C.
2. A provides an optional explanation of why B may be a suitable candidate.
3. C receives a discreet referral notification and independently chooses whether to explore it.
4. C may suggest D from their own network if C believes D may be suitable.
5. D receives a private invitation and independently decides whether to participate.
6. B and D each complete onboarding, state their own intentions/preferences and provide required consent.
7. The matching engine evaluates eligibility and compatibility.
8. B and D independently approve or decline the proposed introduction.
9. The platform facilitates the introduction only after mutual approval.

C is an intermediary, not an administrator of D's dating life. C cannot activate D's account, expose D's private preferences, consent for D or approve an introduction on D's behalf.

#### C. Platform-driven matching across independent networks — CORE CAPABILITY

Example:

- Matchmaker A nominates B.
- An unrelated Matchmaker X independently nominates D.
- A and X do not know each other, have no shared connection and do not initiate a referral.
- B and D independently accept their invitations, complete onboarding and explicitly opt into active matchmaking.
- The platform's matching engine evaluates eligible participants across the active pool and identifies B and D as a possible match.

Workflow:

1. B and D become active participants only after their own acceptance, onboarding and required consent.
2. Each independently opts into platform-generated introductions and can later pause or revoke that setting.
3. The matching engine evaluates the eligible participant pool, including people from unrelated nomination networks.
4. The engine checks mutual preferences, eligibility, availability, deal-breakers, blocks, prior declines and duplicate proposals before generating a candidate.
5. The platform creates a private candidate suggestion or introduction proposal without requiring either nominator to connect the networks.
6. B and D are approached independently through a staged, discreet review process. Do not reveal the other person's identity or participation before the applicable disclosure stage and consent.
7. Each independently approves or declines. Only mutual approval and authorised disclosure permit the introduction and conversation.

Important rules:

- Neither A nor X needs to know the other, communicate with the other or refer their nominee to the other.
- Neither nominator is required to identify or select the other participant.
- The platform must not disclose nomination sources, nominators, referral chains or network membership by default.
- A participant's inclusion in the matching pool is controlled by their own explicit, revocable choice.
- Platform-generated candidate discovery is not consent to meet and does not itself disclose identity or private preferences.
- Participants can pause matching, update preferences and withdraw at any time. The engine must promptly stop new candidate generation when consent is withdrawn or eligibility changes.

#### D. Multiple facilitators

An introduction may have multiple intermediaries. Record the original initiator, referring matchmakers and authorised facilitators. Allow referral acceptance, rejection and revocation. Preserve provenance without granting facilitators additional access to participant data.

#### E. Proposal types

Support:

- DIRECT_INTRODUCTION: one matchmaker proposes two potential participants.
- NETWORK_REFERRAL: one matchmaker refers a potential participant through another matchmaker's network.
- MULTI_PARTY_INTRODUCTION: multiple matchmakers collaborate.
- PLATFORM_DISCOVERED: the matching engine identifies two eligible participants from the active matchmaking pool, regardless of whether their nomination networks are connected.
- PARTICIPANT_REQUESTED: a participant asks for matchmaking assistance.

Do not force a PLATFORM_DISCOVERED candidate to have an initiator, shared facilitator or referral record. Record the matching-engine version, eligibility snapshot, explainable matching reasons, timestamps and relevant consent state for auditability, while minimising sensitive data in logs.

#### F. Network and referral privacy rules

- A referral is not matchmaking consent.
- A recommendation is not permission to disclose private information.
- A matchmaker cannot see private preferences unless the participant explicitly authorises that disclosure.
- A matchmaker cannot see whether a person declined or why.
- Intermediaries never gain access to private conversations.
- Participants can withdraw participation and revoke applicable permissions.
- Proposals expire after a configurable period.
- Prevent repeated unwanted referrals and duplicate proposals.
- Every disclosure must respect field-level/stage-level permissions.
- No intermediary or administrator can override mutual approval.

#### G. Introduction provenance

Securely record:

- Original initiator.
- Referring matchmakers and authorised facilitators.
- Proposed participants.
- Referral relationships.
- Proposal type and creation time.
- Referral acceptance/rejection/revocation.
- Independent participant consent and response states.
- Disclosure events and final outcome.

Provenance is visible only to authorised parties and appropriately privileged administrators. Do not expose a complete referral chain to participants or intermediaries by default if doing so would reveal another person's private network activity.

#### H. Matchmaker UX

Provide clear actions:

- Nominate a friend.
- Suggest two friends for an introduction.
- Refer a friend to another matchmaker.
- Explore a referral received.
- Suggest someone from my trusted network.
- View statuses of referrals I initiated, subject to privacy rules.

Keep the workflow simple and mobile-first. Do not introduce public contact browsing or a social-network feed.

### 6.11 Messaging

Messaging is available only after mutual introduction approval and disclosure authorisation.

Requirements:

- Private conversations with message ownership and access control.
- Blocking and reporting.
- Timestamps, basic text and optional image sharing with safeguards.
- Rate limiting, abuse detection and secure delivery.

Matchmakers must never access conversations. Administrators must not routinely read messages. Exceptional access requires a documented lawful purpose, strict authorisation and audit trail. Do not claim end-to-end encryption unless the complete architecture supports it.

### 6.12 Notifications

Support invitation, invitation-status, verification, introduction, mutual-approval, new-message and security notifications.

Use discreet wording; lock-screen notifications must not reveal dating status, match details or private relationship information. Use provider abstractions for SMS, email and future push notifications. WhatsApp may be used for shareable invitation links and approved notification workflows; do not assume access to private WhatsApp messaging APIs.

### 6.13 Admin dashboard

Include user management, pending invitations, verification status, recommendations, network referrals, introduction proposals and facilitators, reports/safety incidents, support, analytics, audit logs, account restrictions, consent and privacy requests.

Enforce least privilege. Support agents must not automatically access identity documents or sensitive matchmaking information.

### 6.14 Analytics and business metrics

For the Lagos pilot, track:

- Matchmakers recruited.
- Nominations and network referrals submitted.
- Referral acceptance rate.
- Invitation acceptance rate.
- Onboarding completion.
- Active eligible participants.
- Participant distribution by age band, location and relationship intention where aggregation is privacy-safe.
- Identity verification and recommendation completion.
- Suitable introductions offered.
- Platform-discovered candidate suggestions generated from independent nomination networks.
- Conversion and mutual approval rates for platform-discovered introductions, reported separately from direct and network-referral introductions.
- Mutual introduction acceptance.
- Time to first introduction.
- Repeat matchmakers and referral activity.
- User feedback and safety reports.
- Marketing spend and attributable acquisition cost.

Initial pilot hypotheses, not established benchmarks:

- Invitation acceptance: 35–45%.
- Onboarding completion after acceptance: 70%+.
- Participants receiving suitable introductions: 50%+.
- Mutual introduction acceptance: 20–30%+.
- Repeat matchmakers: 30%+.

Never fabricate metrics. Distinguish missing analytics from zero activity. Avoid unnecessary personal relationship data in aggregate dashboards.

## 7. RECOMMENDED TECHNICAL ARCHITECTURE

Build a modular monolith. Do not introduce microservices during the MVP without a compelling, documented reason.

### Frontend

- Next.js, React and TypeScript.
- Tailwind CSS and a consistent component system.
- Responsive, mobile-first design and PWA support.
- Accessible forms and navigation.
- Separate public marketing, matchmaker, participant and admin experiences.

### Backend

- Node.js, NestJS and TypeScript.
- Versioned REST API and OpenAPI/Swagger.
- Prisma ORM.
- DTO validation (class-validator or equivalent).
- Modular architecture and dependency injection.

### Database

- Managed PostgreSQL.
- Prisma migrations, indexes, constraints and referential integrity.
- Transactions for sensitive state transitions.
- UTC timestamps.
- Keep business logic out of frontend components and database-specific stored procedures where practical.

### Background processing

Use Redis and BullMQ for invitation/OTP delivery, email, invitation expiry, matching candidate generation, reminders, analytics aggregation and verification callbacks. Jobs must be idempotent and implement retries, backoff and dead-letter handling. Do not use jobs as a substitute for transactional consistency.

### File storage

Use private S3-compatible storage such as Railway buckets or Cloudflare R2:

- Private buckets and short-lived signed URLs.
- File-type validation and size limits.
- Malware scanning where appropriate.
- Secure deletion.
- Separate policies for profile images and sensitive verification files.
- No public document URLs.

### External integrations

Use replaceable provider interfaces for authentication, SMS, email, identity verification, payments (when monetisation is introduced) and analytics. Avoid vendor lock-in. Provide mock providers for development and automated tests.

## 8. DATABASE DESIGN

Use a normalised relational schema with appropriate foreign keys, unique constraints, indexes and status enums.

Expected entities:

- users
- user_roles
- participant_profiles
- participant_preferences
- matchmaking_pool_preferences (or an equivalent explicit, auditable opt-in/pause state)
- relationship_intentions
- trusted_circle
- nominations
- invitations
- recommendations
- verification_records
- consent_records
- disclosure_permissions
- match_candidates
- match_scores
- introduction_proposals
- introduction_parties
- introduction_facilitators
- introduction_responses
- introduction_consent_records
- network_referrals (single referral entity — see ADR 0006; `matchmaking_referrals` was merged into it)
- conversations
- messages
- blocks
- reports
- safety_incidents
- notifications
- notification_preferences
- audit_logs
- privacy_requests
- admin_users
- feature_flags

The exact schema may be refined during architecture design. Avoid redundant tables where one well-modelled entity with a type/status field is sufficient. In particular, assess whether `matchmaking_referrals` and `network_referrals` represent distinct domain concepts before implementing both; do not duplicate the same event in two tables without a documented reason.

Important invariants:

1. A nomination is separate from a participant profile.
2. A participant profile cannot become active without the person's consent.
3. Verification records are separate from user records.
4. Recommendations are separate from verification records.
5. Introduction approval is independently recorded for each proposed participant.
6. Disclosure permissions are independently managed.
7. An introduction proposal supports multiple facilitators and referral paths without assuming every facilitator knows every participant.
8. Platform-discovered candidates can connect participants from unrelated nomination networks without requiring a matchmaker referral.
9. Only participants who explicitly opt into active platform-wide matching are considered by that discovery process.
10. Private messages are inaccessible through matchmaker relationships.
11. Audit logs are append-only from the application perspective.
12. Sensitive information is not unnecessarily duplicated.
13. Deletion and retention workflows account for legal obligations.

Document purpose and retention policy for each sensitive data category. Use soft deletion only where justified; do not retain sensitive data indefinitely for convenience.

## 9. API DESIGN

Use versioned REST endpoints under `/api/v1`. Refine endpoint structures to match the implemented domain model.

Suggested groups:

**Authentication**

- POST `/auth/otp/request`
- POST `/auth/otp/verify`
- POST `/auth/logout`
- GET `/auth/me`

**Nominations and invitations**

- POST `/nominations`
- GET `/nominations`
- GET `/invitations`
- POST `/invitations/:id/accept`
- POST `/invitations/:id/decline`
- POST `/invitations/:id/resend`

**Participant profiles and preferences**

- GET/PATCH `/participants/me`
- POST `/participants/me/activate`
- POST `/participants/me/withdraw`
- DELETE `/participants/me`
- GET/PUT `/participants/me/preferences`

**Trust and recommendations**

- POST `/verification/start`
- GET `/verification/status`
- POST `/recommendations`
- GET `/recommendations/me`
- POST `/recommendations/:id/accept`
- POST `/recommendations/:id/revoke`

**Trusted Circle**

- GET/POST `/trusted-circle`
- PATCH/DELETE `/trusted-circle/:id`

**Matching discovery**

- GET `/matching/candidates` (return only candidates the authenticated participant is authorised to review)
- POST `/matching/preferences` (set/update platform-wide matching opt-in, pause or withdrawal)
- GET `/matching/preferences`
- POST `/matching/candidates/:id/respond` (independent participant response; enforce staged disclosure)

**Introduction proposals and network referrals**

- POST `/introduction-proposals`
- GET `/introduction-proposals`
- GET `/introduction-proposals/:id`
- POST `/introduction-proposals/:id/respond`
- POST `/introduction-proposals/:id/withdraw`
- POST `/introduction-proposals/:id/facilitators`
- POST `/network-referrals`
- GET `/network-referrals`
- POST `/network-referrals/:id/accept`
- POST `/network-referrals/:id/decline`
- POST `/network-referrals/:id/revoke`

**Introductions**

- GET `/introductions`
- GET `/introductions/:id`
- POST `/introductions/:id/approve`
- POST `/introductions/:id/decline`
- POST `/introductions/:id/withdraw`

**Messaging and safety**

- GET `/conversations`
- GET `/conversations/:id/messages`
- POST `/conversations/:id/messages`
- POST `/blocks`
- DELETE `/blocks/:id`
- POST `/reports`

**Privacy**

- GET `/privacy/consents`
- PATCH `/privacy/disclosure-permissions`
- POST `/privacy/withdraw-consent`
- POST `/privacy/requests`

**Admin**

- GET `/admin/users`
- GET `/admin/verifications`
- GET `/admin/reports`
- GET `/admin/introductions`
- GET `/admin/network-referrals`
- GET `/admin/analytics`
- GET `/admin/audit-logs`

Never trust client-supplied user IDs for access control. Derive identity from the verified session/token. Enforce object-level authorisation on every resource and validate that every actor is authorised for the requested state transition.

## 10. SECURITY REQUIREMENTS

Implement strict input validation, output sanitisation, authentication/authorisation, RBAC, object-level access control, rate limiting, CSRF protection where applicable, secure CORS/cookies, IDOR and account-enumeration protection, SQL injection and XSS protection, secure uploads, signed URLs, secrets management, encryption in transit/at rest, application-level encryption for especially sensitive fields where justified, audit logging, dependency checks and secure error handling.

Never commit secrets, log OTPs/tokens/raw identity documents, unnecessarily log private messages, expose database credentials or sensitive error details, or return unrestricted database entities from controllers. Use DTOs and explicit response models. Apply data minimisation.

Test access to introductions, referral chains, nominations, preferences, consent records, identity status and messages against unauthorised actors. Treat cross-network referrals as a high-risk authorisation boundary.

## 11. PRIVACY AND NIGERIAN REGULATORY CONSIDERATIONS

Design with the Nigeria Data Protection Act 2023 and applicable NDPC guidance in mind. This is an engineering requirement, not a substitute for legal advice. Obtain appropriate Nigerian privacy and legal review before public launch.

Implement clear privacy notices, purpose limitation, data minimisation, appropriate consent, consent versioning, withdrawal, access/correction/deletion requests, retention schedules, restricted administrator access, breach response, vendor due diligence, cross-border transfer safeguards and a privacy impact assessment where required or appropriate.

Do not assume hosting outside Nigeria is automatically compliant or non-compliant. Obtain advice and document safeguards. Do not collect religious, ethnic, health or other sensitive information unless there is a clearly justified purpose, lawful basis and appropriate consent/safeguards. Never infer sensitive characteristics.

## 12. UX/UI DESIGN DIRECTION

The product must feel private, premium, warm, trustworthy, modern, mature, discreet and human.

Avoid conventional swipe-app patterns, public browsing, excessive hearts/roses, romantic gradients and stereotypical dating imagery. Use refined colours and typography. Communicate privacy and trust without making the experience feel like a compliance form.

Motion follows [`docs/motion.md`](docs/motion.md) on mobile, web and admin: crisp tokens, 50 ms row stagger, shorter exits, response under 100 ms with progress past 400 ms, Fitts and Hick, and the shared patterns (hold to confirm for deletes, button to progress, toast stack, origin-aware menus, search expand, tab glide, ink wipe).

Prioritise mobile-first layouts, short forms, clear consent language, friendly empty states, verification explanations, discreet notifications, accessible contrast, consistent spacing, loading/error states and responsive layouts.

Important experiences:

1. Public landing page.
2. Matchmaker registration.
3. Nominate a friend.
4. Direct introduction proposal (suggest two friends).
5. Cross-network referral initiation and acceptance.
6. Invitation acceptance/decline.
7. Participant onboarding.
8. Privacy and consent settings.
9. Identity verification.
10. Personal recommendation.
11. Trusted Circle management.
12. Participant preferences.
13. Introduction recommendations and approval/decline.
14. Referral and facilitator status views.
15. Private messaging.
16. Blocking and reporting.
17. Participant account management.
18. Admin dashboard.

## 13. MVP DELIVERY PRIORITIES

Build incrementally; do not implement every future capability before the core product works.

**Phase 1 — Foundation**

- Repository setup and inspection.
- Frontend/backend structure.
- Database schema.
- Authentication and roles.
- Security foundations.
- CI/CD and basic landing page.

**Phase 2 — Nomination and invitations**

- Matchmaker onboarding.
- Nomination workflow.
- Secure invitation links.
- Accept/decline and expiry.
- Notification integration.

**Phase 3 — Private participation**

- Participant onboarding.
- Consent and preferences.
- Relationship intentions.
- Disclosure permissions.
- Trusted Circle.

**Phase 4 — Trust Framework**

- Phone verification.
- Identity verification integration.
- Recommendation workflows.
- Credibility indicators.
- Verification review interface.

**Phase 5 — Matching and all introduction paths**

- Compatibility questionnaire and rules-based matching.
- Explicit opt-in/pause controls for platform-wide candidate discovery.
- Platform-driven matching across unrelated nomination networks, without requiring a referral or shared matchmaker.
- Direct friend-to-friend introduction proposals.
- Cross-network referral workflow.
- Multi-party facilitator/provenance model.
- Candidate review and duplicate detection.
- Independent mutual approval.
- Approved disclosure.

**Phase 6 — Communication and safety**

- Private messaging.
- Blocking/reporting.
- Safety administration.
- Audit logs and privacy requests.

**Phase 7 — Pilot readiness**

- Analytics.
- Performance/security testing.
- Error monitoring and operational dashboards.
- Production deployment.
- Lagos pilot readiness review.

Keep direct introductions and cross-network referrals in the domain model from the start. Their full UI can be delivered in a vertical slice, but do not design the data model around a single matchmaker knowing both participants.

## 14. TESTING REQUIREMENTS

Write automated tests throughout development.

**Unit tests**

- Matching eligibility and compatibility.
- Consent validation and revocation.
- Invitation expiry and token validation.
- Recommendation permissions.
- Introduction state transitions.
- Disclosure permissions.
- Referral state transitions and facilitator permissions.
- Duplicate proposal detection.
- Access-control rules.

**Integration tests**

- Authentication and database operations.
- Invitation and nomination workflows.
- Verification-provider integration.
- Notification delivery.
- Direct introduction creation.
- Cross-network referral from A to C, then C's suggestion of D.
- Independent nominations by unrelated matchmakers A and X; after B and D independently accept, onboard and opt in, platform-wide discovery can identify them without A and X connecting.
- Platform-wide matching excludes participants who have paused/withdrawn consent and rechecks eligibility before proposal and disclosure.
- Independent participant consent.
- Mutual approval and disclosure.
- Messaging authorisation.
- Referral revocation and expiry.

**End-to-end tests**

1. A matchmaker registers and nominates a friend.
2. The nominee accepts, completes onboarding and consents.
3. A direct matchmaker proposes two people; each independently joins/consents and approves.
4. Matchmaker A refers participant B to matchmaker C; C suggests D; D independently accepts and onboards.
5. Unrelated matchmakers A and X independently nominate B and D; B and D opt into platform-wide matching; the engine discovers a potential match without any referral between A and X.
6. B and D independently approve; only authorised information is disclosed and a conversation is created.

Also test nominee decline, invitation expiry, one-sided introduction decline, consent withdrawal, blocking, unauthorised matchmaker access to conversations, cross-network data leakage, IDOR/BOLA, unauthorised user access to another participant's data, and admin actions outside role permissions.

No critical privacy or authorisation test may be skipped to meet a deadline.

## 15. DEVELOPMENT STANDARDS

Use TypeScript strict mode, clear naming, small focused modules, dependency injection, separation of business logic/infrastructure, DTO validation, centralised error handling, structured logging, environment-based configuration, migrations, reusable UI components, meaningful tests, API documentation, formatting and linting.

Avoid massive controllers/services, duplicated logic, hardcoded secrets/providers, unnecessary abstractions/dependencies, premature microservices, fake implementations presented as complete features and placeholder buttons.

If a provider is not configured, implement a clearly labelled development mock and document the missing configuration. Never pretend a verification, notification or payment succeeded when it did not.

## 16. ENVIRONMENT AND DEPLOYMENT

Provide separate local, testing, staging and production configurations.

Include `.env.example`, Dockerfile(s), Docker Compose for local dependencies, migration commands, seed scripts with fictional Nigerian test data, CI workflow, deployment documentation, health/readiness checks and backup/recovery documentation.

Never put real personal information in seed data or commit real environment files/credentials. Migrations must be safe, reversible where practical and reviewed before production deployment.

## 17. FUTURE SCALABILITY

Keep clean module boundaries and provider interfaces for future:

- Advanced matchmaking recommendations.
- Human-assisted premium matchmaking.
- Premium memberships.
- Curated offline matchmaking events.
- Payments.
- Referral and ambassador programmes.
- Advanced fraud detection.
- Push notifications and advanced analytics.
- Multi-city and additional African-market expansion.

Do not build these prematurely. Do not introduce microservices until traffic, operational needs or team structure justify them.

## 18. HOW YOU MUST WORK AS AN AI CODING AGENT

### Step 1 — Inspect before building

Inspect the existing repository, framework, conventions, documentation, functionality, incomplete features and environment configuration. Do not overwrite working code without understanding it. If empty, establish the project structure.

### Step 2 — Establish the architecture

Produce a directory structure, system architecture overview, database relationships, module responsibilities, authentication/authorisation strategy, provider integration strategy and deployment architecture. Document important decisions in ADRs.

Explicitly model direct introductions and cross-network referrals. Identify privacy boundaries and permission checks for every participant, matchmaker, facilitator and administrator role.

### Step 3 — Create an implementation plan

Break work into small, verifiable tasks. Identify dependencies and prioritise foundations. Do not generate the entire platform in one uncontrolled operation.

### Step 4 — Implement complete vertical slices

For each feature:

1. Define expected behaviour.
2. Design the data model.
3. Implement backend logic.
4. Implement API validation and authorisation.
5. Implement frontend functionality.
6. Add automated tests.
7. Verify the user journey.
8. Update documentation.

A UI alone does not make a feature complete.

### Step 5 — Verify

Run linting, type checking, unit/integration/end-to-end tests where available, migration checks and security-sensitive access-path checks. Resolve errors before declaring completion. Never claim unverified functionality is complete.

### Step 6 — Report progress

At the end of each task report:

- What was implemented.
- Important files created/modified.
- Database changes.
- APIs introduced/modified.
- Tests executed and results.
- Remaining work.
- External configuration required.
- Known limitations.

Make sensible low-risk assumptions and document them. Ask the product owner only when ambiguity materially affects privacy, consent, security, business rules or user experience.

### Step 7 — Protect product integrity

If an implementation conflicts with privacy, security, consent or product philosophy, explain the conflict and propose a safer implementation. Never silently weaken privacy promises for implementation convenience.

## 19. DEFINITION OF MVP SUCCESS

The MVP is ready for a controlled Lagos pilot when:

- A matchmaker can register and nominate a friend.
- A nominee can privately accept or decline.
- No active participant profile is created without consent.
- Participants can complete private onboarding and manage preferences/consent.
- Identity verification status can be managed.
- Friends can provide consent-based recommendations.
- Participants can manage trusted matchmakers.
- A matchmaker can propose a direct introduction between two friends.
- A matchmaker can refer a potential participant through another matchmaker's network.
- The second matchmaker can suggest someone from their own network without exposing private data.
- Both proposed participants independently consent and approve.
- Multiple facilitators and introduction provenance are handled securely.
- Approved information is disclosed according to permissions.
- Private messaging works only after mutual approval.
- Participants can block and report others.
- Administrators can manage safety issues with least privilege.
- Sensitive data is protected and retention is documented.
- Analytics measure acquisition, referral and introduction funnels.
- Core workflows have automated tests.
- The application can be deployed and monitored reliably.

Do not optimise for vanity metrics such as downloads at the expense of meaningful introductions, trust and safety.

## 20. FINAL INSTRUCTION

Build this platform as if people's privacy, dignity and trust depend on your engineering decisions — because they do.

The competitive advantage is the combination of:

1. Private participation.
2. Consent-driven friend nominations.
3. Direct friend-to-friend introductions.
4. Cross-network and multi-party matchmaking.
5. Identity authenticity.
6. Social credibility.
7. Confirmed relationship intentions.
8. Compatibility-based introductions.
9. Mutual approval.
10. Respectful and secure communication.

Keep the MVP lean, but never compromise these foundations. Prioritise a working, secure and coherent product over a large collection of unfinished features.

Start by inspecting the repository, proposing the architecture and producing the implementation plan. Then begin implementation in manageable, testable phases.
