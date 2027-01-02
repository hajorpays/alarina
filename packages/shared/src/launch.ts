/**
 * Founding Circles (ADR 0083): a launch mode the team switches on and off. While it's on, circles
 * work as always and the open pool (ADR 0034) stays closed, so people fill circles first.
 */
import type { Breakdown } from './analytics';

/** What a coordinator aims for. A goal to work towards, never a rule: circles open at CIRCLE_OPENS_AT. */
export const CIRCLE_GOAL = 5;

/** Below this many people the app shows no number at all. */
export const PEOPLE_IN_MIN = 20;

/** "120+ people are in": a real count, rounded down to the ten, or null while it's small. */
export function peopleInBand(n: number): number | null {
  return n < PEOPLE_IN_MIN ? null : Math.floor(n / 10) * 10;
}

/** GET /launch: what the app needs to know. */
export interface LaunchView {
  /** Founding Circles is on for this person (never for the App Store review world). */
  founding: boolean;
  /** People in so far, rounded down to the ten; null while small or when the mode is off. */
  peopleIn: number | null;
}

/** The team's own guesses for when it's worth opening. Not benchmarks: change them as you learn. */
export const OPENING_GOALS = {
  /** Vouched singles in Lagos. */
  lagosSingles: 150,
  /** Neither gender above this share. */
  maxGenderShare: 0.6,
  /** Most singles should have at least this many people who fit. */
  fitsEach: 5,
  /** "Most". */
  fitsShare: 0.7,
} as const;

export interface LaunchGoal {
  key: 'LAGOS' | 'BALANCE' | 'FITS';
  /** null = too few people to say without singling someone out. */
  value: number | null;
  target: number;
  met: boolean;
}

export interface AdminLaunchCircle {
  id: string;
  name: string | null;
  members: number;
  createdAt: string;
  /** The coordinator is still waiting for the team's approval, so invites are held. */
  awaitingApproval: boolean;
}

/** GET /admin/launch: counts only, with small groups hidden (ADR 0018). */
export interface AdminLaunchView {
  founding: boolean;
  updatedAt: string | null;
  /** Singles set up, with a photo and vouched for. */
  vouchedSingles: number;
  /** Of those, how many chose to be seen by everyone who fits: who is in the pool on opening day. */
  openOnDay: number;
  byGender: Breakdown;
  byState: Breakdown;
  goals: LaunchGoal[];
  circles: { total: number; atGoal: number; short: AdminLaunchCircle[] };
  recommendersWaiting: number;
}
