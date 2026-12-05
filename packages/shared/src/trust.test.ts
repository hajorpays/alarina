import { describe, expect, it } from 'vitest';
import { credibilityIndicators, recommenderVisibleStatus } from './trust';

const none = {
  phoneVerified: false,
  identityVerified: false,
  selfieVerified: false,
  acceptedRecommendations: 0,
  intentionConfirmed: false,
};

describe('credibility indicators', () => {
  it('lists separate facts, never a score', () => {
    expect(credibilityIndicators(none)).toEqual([]);
    expect(
      credibilityIndicators({
        phoneVerified: true,
        identityVerified: true,
        selfieVerified: true,
        acceptedRecommendations: 1,
        intentionConfirmed: true,
      }),
    ).toEqual([
      'PHONE_VERIFIED',
      'IDENTITY_VERIFIED',
      'SELFIE_VERIFIED',
      'FRIEND_RECOMMENDED',
      'INTENTION_CONFIRMED',
    ]);
  });
  it('only counts a selfie alongside a verified identity', () => {
    expect(credibilityIndicators({ ...none, selfieVerified: true })).toEqual([]);
  });
  it('says "several friends" from two recommendations', () => {
    expect(credibilityIndicators({ ...none, acceptedRecommendations: 3 })).toEqual([
      'MULTIPLE_RECOMMENDATIONS',
    ]);
  });
});

describe('recommender visible status', () => {
  it('never reveals whether a recommendation was declined', () => {
    expect(recommenderVisibleStatus('ACCEPTED')).toBe('RESPONDED');
    expect(recommenderVisibleStatus('DECLINED')).toBe('RESPONDED');
    expect(recommenderVisibleStatus('PENDING')).toBe('SENT');
    expect(recommenderVisibleStatus('REVOKED')).toBe('WITHDRAWN');
  });
});
