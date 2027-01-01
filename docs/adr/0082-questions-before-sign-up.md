# 0082: How it works, then questions before sign-up

- Status: Accepted (owner, 2026-12-30)
- Refines: 0035 (welcome screen; now the couple video, owner 2026-12-20), 0039 (guided setup)

## Context

The owner wants onboarding that makes people feel understood before they sign up, the way some
health apps ask about your symptoms first, and that shows how the app works the way calorie apps
show a camera scan. Research on Nigerian singles (Zikoko State of Love 2026, 10,000+ people: about
4 in 10 met their partner through friends or events, 1 in 10 through an app; kindness is the most
valued quality; money pressure is common), plus reporting on marriage pressure, fake profiles and
talking stages, shaped the questions.

## Decision

1. The welcome screen keeps the couple video. **Get Started** opens a new flow; **I have an
   account** shows the sign-in buttons as before.
2. **How it works**: an opening scene with fictional people (stock models): two people
   with the friend who knows them both between them, then three steps (friends vouch, you meet
   people who fit, you both say yes first).
3. **The goal first** (owner, 2026-12-31), one question at a time, before any account, each with a
   short reply: who you're here for; this time next year, where you want to be (your goal, kept in
   sight above every question after it); what you're so done with; whether you'd want to know who
   likes you; who you'd rather didn't know; who'll scream loudest when you bring them home. For
   someone here for their friends, their own six (owner, 2027-01-01): which friend deserves a love
   story (their goal, kept in sight); what they've watched them go through; what they'd tell someone
   about them; their own love story (their status, never shown); and where they'll be on the big day.
   "Myself" says "I'm single", so status is never asked again. Three more (one who fits, what earns your
   trust, another city) were dropped on 2027-01-01 to keep it short.
4. **The ending shows how it goes for them** (owner, 2027-01-01;
   `apps/mobile/src/features/start-ending.tsx`): one page that plays by itself like a status, its
   four bars filling at the top, with their goal kept in sight and Create My Account there from the
   start. The same plain circles (You, Friend, Them) carry through: someone you know vouches for
   you; you meet someone who fits, on a card like the ones in Discover; you both say yes, and say
   hello. Matchmakers see their own: you vouch, you bring friends together, they both say yes. It
   comes to rest on **how we help them get to that goal** (owner, 2027-01-01; `planFor`): each thing
   they told us, crossed out if they're done with it, turned into what we do about it ("Talking
   stages" into "Only people open to marriage"). Those lines follow the real rules (ADR 0003). Tap
   or swipe to go on, tap the left edge to go back; with reduced motion each beat is a still.
   Several questions lead to what Plus adds (ADR 0065). **Plus is mentioned only while the paywall
   is on** (`plus` on `GET /auth/channels`) and is labelled. No outcome or date is promised: the
   goal is theirs. Three pages (a heart, swipeable cards, a road) and a goal card that turned over
   were tried first and dropped: too much to work out.
5. Answers stay **on the phone** until sign-up; afterwards setup
   reuses who they're here for, their status and their goal, so nothing is asked twice; the goal is
   shown with a way to change it, and is saved only when they continue (ADR 0039). No tribe, no genotype, no religion is
   asked here ("Fear of God" is a quality they care about, not their faith).
6. Every statistic shown is real and sourced; nothing claims a match before one exists. A
   "your people are here" screen with real, rounded counts is left for later (it needs a
   rate-limited count with small numbers hidden).
7. Look (owner, 2026-12-31): type and a sheet (`apps/mobile/src/features/scene.tsx`); only the ending has drawings, in plain
   shapes, never photos or characters.
   A deep coral scene and animated characters were each tried and dropped (too much red, then
   childish). The app's own page, light or dark, with coral only for buttons, icons, progress and
   what you pick. The question sits on the sheet's edge and moves with it as it rises and falls to
   fit; our reply stands alone in the middle of the page. Words come in quickly one after another;
   nothing bounces. Every page has something to press (owner, 2026-12-31): tapping
   an answer moves on by itself, and a page that only says something waits for its Continue. The guided setup (ADR 0039) uses the same scene.
8. No promise we can't keep: nothing says "no fake profiles".
9. Create My Account and I Have an Account carry on in the same scene (owner, 2026-12-31): email,
   code, then age and terms for someone new. Neither shows the welcome video again, including on
   the way back from Google on the web. Back returns to the plan with the answers kept.
