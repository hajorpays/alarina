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
2. **How it works**: a card in the conversation with fictional people (stock models): two people
   with the friend who knows them both between them, then three steps (friends vouch, you meet
   people who fit, you both say yes first).
3. **One question at a time** in the conversation, before any account, each answered with a short
   reply (sometimes a card: a real statistic, the safety checklist, the qualities you chose):
   who you're here for (yourself, or a friend: then the matchmaker path); what you're looking for;
   how dating has been (talking stages, situationships, fake profiles, money talk too soon, people
   who say serious but aren't); "when are you introducing someone to us?" (how often they hear it); where you'd rather
   meet; what would make you feel safe (all of it built in); what matters in a partner
   (up to 3); who knows you best.
4. **Your plan**: a numbered list built only from their answers, then sign-up.
5. Answers stay **on the phone** until sign-up; afterwards only "what you're looking for"
   pre-fills setup, and the person still confirms it there. No tribe, no genotype, no religion is
   asked here ("Fear of God" is a quality they care about, not their faith).
6. Every statistic shown is real and sourced; nothing claims a match before one exists. A
   "your people are here" screen with real, rounded counts is left for later (it needs a
   rate-limited count with small numbers hidden).
7. Look: a native iOS Messages conversation. Alárinà ("matchmaker"; the companion is not known before sign-up) in grey bubbles, your replies in coral, tails on the last bubble of a group, a frosted header with her avatar and a thin coral progress line, a timestamp and "Read" under your latest message. Answers are not styled as quick replies: a raised "Your answer" panel under each question holds full rows with a tick (two columns past four), says "Pick one", "Pick any" or "Pick up to 3", and has a full-width Send button where you pick several, so it is clear an answer is expected (owner, 2026-12-30). How it works and your plan are cards. Plain white or black background, following light and dark. Motion follows `docs/motion.md`.
