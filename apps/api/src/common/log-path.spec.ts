import { loggablePath } from './log-path';

describe('loggablePath', () => {
  it('drops the query string and hides link tokens, keeping route words and ids', () => {
    const token = 'q2Xh0zH5mF3kT9wPzY7uV1bN4cR8sL6dA0eG2iJ5oK';
    expect(loggablePath(`/api/v1/guest/nominations/${token}/withdraw?x=1`)).toBe(
      '/api/v1/guest/nominations/:token/withdraw',
    );
    expect(loggablePath('/api/v1/circles/0b0e1c9a-8f1e-4c1a-9b7e-1d2e3f4a5b6c/link')).toBe(
      '/api/v1/circles/0b0e1c9a-8f1e-4c1a-9b7e-1d2e3f4a5b6c/link',
    );
    expect(loggablePath('/api/v1/introduction-proposals/people/misfits')).toBe(
      '/api/v1/introduction-proposals/people/misfits',
    );
    expect(loggablePath('/api/v1/circles/mine/pass-offers')).toBe('/api/v1/circles/mine/pass-offers');
  });

  it('treats an undecodable segment as a secret', () => {
    expect(loggablePath('/api/v1/guest/nominations/%E0%A4%A')).toBe('/api/v1/guest/nominations/:token');
  });
});
