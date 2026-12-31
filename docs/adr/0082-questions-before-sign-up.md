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
3. **One question at a time**, before any account, each answered with a short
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
7. Look (owner, 2026-12-31, after the Fuse wallet onboarding they shared; the iOS Messages look was
   "too basic"): a clean page that follows light and dark, with one curved coral glow. On the hello,
   a wheel rolls through who could introduce you. **Let's Go** sends the glow up the whole screen to
   rest at the top. The questions are one list of steps: the open step shows the question and its
   answers, then Alárinà's reply, then folds into a quiet row with your answer (tap it to change it)
   as the next one opens. The glow shifts shade with each step, always within coral. At the end the
   rows gather in the middle, "Putting your plan together" becomes a tick, and the plan arrives over
   the glow. Short replies move on by themselves (a tap goes sooner; never with reduced motion); the
   statistic waits for Continue. Timings are `morph` and `sweep` in `docs/motion.md`. This glow is
   the one exception to "no gradients on UI chrome"; the guided setup after sign-up shares it (ADR 0039).
8. No promise we can't keep: "Verified ID" is offered only while `ID_CHECK` is on, and nothing says
   "no fake profiles".
