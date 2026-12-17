# Architecture Decision Records

| ADR                                                      | Title                                                                 | Status                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------- |
| [0001](0001-modular-monolith-and-stack.md)               | Modular monolith, stack and repository layout                         | Accepted                                           |
| [0002](0002-gender-and-introduction-preference.md)       | Gender and introduction-preference fields                             | Accepted (pilot combinations pending legal advice) |
| [0003](0003-relationship-intention-compatibility.md)     | Relationship-intention compatibility matrix                           | Accepted                                           |
| [0004](0004-faith-and-sensitive-data.md)                 | Faith, values and sensitive data                                      | Accepted                                           |
| [0005](0005-staged-disclosure.md)                        | Staged disclosure for introductions                                   | Accepted                                           |
| [0006](0006-referral-data-model.md)                      | Single referral entity and facilitator model                          | Accepted                                           |
| [0007](0007-age-assurance-and-verification-gating.md)    | Age assurance and identity-verification gating                        | Accepted                                           |
| [0008](0008-providers-and-hosting.md)                    | External providers and hosting                                        | Accepted (accounts/legal sign-off pending)         |
| [0009](0009-invitation-delivery-and-contact-limits.md)   | Invitation delivery and contact limits                                | Accepted                                           |
| [0010](0010-conversation-lifecycle-and-retention.md)     | Conversation lifecycle, retention and text-only messaging             | Accepted                                           |
| [0011](0011-authentication-and-sessions.md)              | Authentication and session strategy                                   | Accepted                                           |
| [0012](0012-nomination-and-invitation-design.md)         | Nomination and invitation design                                      | Accepted                                           |
| [0013](0013-private-participation-and-trusted-circle.md) | Private participation, disclosure and Trusted Circle                  | Accepted                                           |
| [0014](0014-trust-framework.md)                          | Trust framework: verification, recommendations, indicators            | Accepted (Smile ID adapter pending account)        |
| [0015](0015-matching-and-introductions.md)               | Matching engine, introductions and network referrals                  | Accepted (engine waits for ADR 0002 pairings)      |
| [0016](0016-communication-safety-and-privacy-rights.md)  | Messaging, safety review and privacy rights                           | Accepted (retention periods pending counsel)       |
| [0017](0017-realtime-signals-presence-and-typing.md)     | Real-time signals, presence and typing (WebSockets)                   | Accepted                                           |
| [0018](0018-analytics-and-operational-monitoring.md)     | Pilot analytics and operational monitoring                            | Accepted                                           |
| [0019](0019-out-of-app-notifications.md)                 | Out-of-app notifications (discreet SMS nudges)                        | Accepted (sends once Termii is configured)         |
| [0020](0020-pilot-operations-controls.md)                | Pilot operations controls: pauses, step-up, appeals                   | Accepted                                           |
| [0021](0021-nationwide-location.md)                      | Nationwide location: state plus optional city                         | Accepted                                           |
| [0022](0022-email-invitations-brevo.md)                  | Email invitations through Brevo                                       | Accepted (sends once Brevo is configured)          |
| [0023](0023-email-first-sign-in.md)                      | Email-first sign-in codes and nudges (no SMS charges)                 | Accepted (sends once Brevo is configured)          |
| [0024](0024-sms-switched-off.md)                         | SMS switched off for the MVP (email only)                             | Accepted                                           |
| [0025](0025-native-mobile-app.md)                        | Native mobile app (Expo) and Bearer session transport                 | Accepted                                           |
| [0026](0026-push-notifications.md)                       | Discreet push nudges for the native app                               | Accepted (sends once EAS and Expo push are set up) |
| [0027](0027-member-photos.md)                            | Member photos, shown only after mutual approval                       | Accepted                                           |
| [0028](0028-unnamed-matchmakers.md)                      | Matchmakers may stay unnamed to the person they nominate or recommend | Accepted                                           |
| [0029](0029-password-and-google-sign-in.md)              | Email + password and "Continue with Google" sign-in                   | Accepted                                           |
| [0030](0030-guest-matchmakers.md)                        | Guest matchmakers (no account) and matchmaker mode                    | Accepted                                           |
| [0031](0031-circles.md)                                  | Circles, passes, Interested / Not now, Spotlight; mobile redesign     | Accepted                                           |
| [0032](0032-friends-and-singles-circles.md) | Friends vs Singles Circles; join through a member; members browse freely; newcomers | Accepted |
| [0033](0033-several-circles-and-join-requests.md) | Several circles per coordinator; join requests with silent "Not now"; coordinator-only visibility | Accepted |
| [0034](0034-open-singles-and-required-photo.md) | Open singles in Discover (two-way, consented); required photo; how-to-meet setup step; no anonymous introductions | Accepted |
| [0035](0035-apple-sign-in-widget-tour-reminders.md) | Sign in with Apple; phone-video welcome; discreet iOS widget; local comeback reminders; app tour; never out of the app to verify | Accepted |
| [0036](0036-open-circles-and-friend-chats.md) | A circle opens at two singles (never an empty circle); mutual friends can chat privately | Accepted |
| [0037](0037-circle-email-invites.md) | A coordinator invites a friend into their circle by email; they say yes in the app once set up with a photo; the coordinator never learns if the address had an account | Accepted |
| [0038](0038-genotype-matching-rule.md) | Genotype as a hidden, separately consented matching rule | Accepted |
| [0039](0039-companion-word-for-the-day-guided-setup.md) | Companion (Obi/Phebe), word for the day, goal-first guided setup | Accepted |
| [0040](0040-staff-accounts-are-staff-only.md) | Staff accounts are staff-only: no member routes, the app opens on Staff Tools | Accepted |
| [0041](0041-circle-join-links-and-revocable-spotlights.md) | Circle join links replace email invites; friend code links; Spotlights can be withdrawn; every take-back asks first | Accepted |
| [0042](0042-pair-rules-best-fit-and-pass-live-activity.md) | Pair rules for matchmakers, best fit on a pass, pass Live Activity | Accepted |
| [0043](0043-joined-members-only-and-check-ins.md) | Match Two Members uses joined members only; matchmakers can check in on past matches | Accepted |
| [0044](0044-specific-asks-and-companion-check-ins.md) | Asks are specific (match, pass, invite), up to three people; the companion checks in | Accepted |
| [0045](0045-invite-links.md) | Invite a friend with a link you share yourself (WhatsApp); email is the fallback | Accepted |
| [0046](0046-prompts-likes-and-verified-chats.md) | Verified ID before sending in a match chat; profile prompts; likes on a photo or answer with a comment | Accepted |
| [0047](0047-dojah-identity-verification.md) | Dojah (NIN + selfie on its hosted flow) as the ID provider, sandbox first; results always fetched with our key | Accepted |
| [0048](0048-singles-only-recommenders-and-circle-cards.md) | Only singles take part; married, engaged or partnered people are recommenders only. Join and visit on each circle card | Accepted |
| [0049](0049-pass-offers-for-friends-outside-the-circle.md) | A coordinator offers a friend outside the circle a pass for 1, 3 or 7 days; it starts on their yes and an answer is never shown | Accepted |
| [0050](0050-security-hardening-before-pen-test.md) | Security hardening before the pen test: staff second factor, shared per-account rate limits, email caps, no tokens in logs, CSP | Accepted |
| [0051](0051-no-passwords-stay-signed-in.md) | No passwords: email codes (plus Google and Apple); the phone stays signed in while used; Face ID or fingerprint on every return; "confirm it's you" by emailed code | Accepted |
| [0052](0052-rich-chats-view-once-media.md) | Rich chats: view-once photos and videos (screenshots blocked or announced), voice notes at 1×/1.5×/2×, replies, reactions, stars, archive, delete for me / everyone (48 h), disappearing messages; reports keep their own media copy | Accepted |
| [0053](0053-circle-members-help-and-verified-chats.md) | A verified ID for every chat; circle member list and circle chats; Browse shows only people you haven't answered; report friends and fellow members; Help to the team (also via the companion) and twice-weekly companion check-ins | Accepted |
| [0054](0054-no-staff-in-the-app-brevo-smtp.md) | Staff don't use the phone app (sessions refused, screens removed; a web admin dashboard comes later); email through Brevo's SMTP relay from alarina@aysynclabs.com, never to reserved test domains | Accepted |
| [0055](0055-coordinators-set-up-a-friends-profile.md) | A coordinator sets up a friend's profile (one face photo, name, email); the friend says yes by email without the app, answering only what the hard rules need; shown in that one circle for 30 days, labelled, never messageable; daily interest email that never names anyone; Hide deletes at once; signing up makes it theirs | Accepted |
| [0056](0056-friends-first.md) | Friends first: anyone new is added as a friend (code, link, set-up or email) in Add a Friend; a circle is filled only from your friends; opening a circle link makes you friends and the invite waits for your yes; every member is the coordinator's friend; members suggest, the coordinator decides | Accepted |
| [0057](0057-snap-style-chat.md) | Snap-style chat: after viewing by default with save in chat, edit within 5 minutes, one replay of view-once items, mute, streaks, our own stickers (GIFs removed for now), drawing and text on photos; no location sharing | Accepted |
| [0058](0058-keeping-it-for-relationships.md) | Keeping it for relationships: verified ID required once deployed; photos by both people's agreement in match and circle chats; "after viewing" off by default there; community standards agreed in setup; a "sex or paid dating" report category; "Be open" needs a circle or a recommendation; the open intention reworded | Accepted |
| [0059](0059-hosting-on-railway.md) | Hosting on Railway: API, web, Postgres and Redis in one Railway project per environment, EU West, private network, sealed variables, point-in-time recovery; nothing on AWS | Accepted |
| [0060](0060-app-store-readiness.md) | App Store readiness: a fixed-code review sign-in for one address, a separate review world of fictional people that real members never see, Sign in with Apple revoked on account deletion, privacy manifests | Accepted |
| [0061](0061-sister-circles.md) | Sister circles: two friends' circles browse each other for a week once both coordinators agree; one at a time; only members shown to visitors, any of whom can step out; every hard rule kept; coordinators never see who browsed | Accepted |
| [0062](0062-admin-dashboard-api.md) | Staff routes for the web admin dashboard: exact account search (whole email or id prefix, never a name), account summary with counts only, suspend and restore through the safety mechanics with step-up, circles overview, operations lists without identities, suppressed trends and a Lagos-time heatmap; every look audited | Accepted |
| [0063](0063-admin-dashboard-app.md) | The admin dashboard: a separate staff-only Next.js app on its own domain, staff sign-in plus authenticator, role-aware sections the API still checks, smoky-glass bento look with GSAP and Motion animations and live appearance settings | Accepted |
| [0064](0064-vouched-launch-approved-recommenders.md) | Vouched launch: the team approves recommenders; a single is seen once an approved recommender vouches (their circle or a recommendation); `VOUCHED_LAUNCH` replaces the ID checks until Dojah | Accepted |
| [0065](0065-plus-subscription-paywall.md) | MyAlárinà Plus: recommenders, safety, replying and being seen always free; free members see a likes count and meet likers one at a time; Plus adds the full Likes You list, Today's Best Fit, Private Mode, trust filters, Travel Mode, unlimited Interested, longer passes and weekly numbers; 7-day trial from the day you're vouched; founding members free; no paid boosts; Concierge later | Accepted |
| [0066](0066-referrals-and-ambassadors.md) | Referrals and ambassadors: "give a week, get a week" of Plus when an invited friend is seen or approved as a recommender (batched, no names); approved ambassadors earn a share of Plus payments for 12 months, never from vouches or sign-ups, with counts-only dashboards, held commissions and ID-checked payouts | Proposed |

All numeric limits in these ADRs are **initial configurable defaults**, not hard-coded constants.
