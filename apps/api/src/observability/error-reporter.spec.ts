import { sanitiseError } from './error-reporter';

describe('sanitiseError', () => {
  it('drops database messages but keeps the type, code and stack frames', () => {
    const err = Object.assign(new Error('Unique constraint failed: phone +2348030000000'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
    });
    const s = sanitiseError(err);
    expect(s).toMatchObject({ type: 'PrismaClientKnownRequestError', code: 'P2002' });
    expect(s.message).toBeUndefined();
    expect(s.stack).toMatch(/^\s*at /);
    expect(JSON.stringify(s)).not.toContain('+234');
  });

  it('treats any P-code as a database error', () => {
    const err = Object.assign(new Error('value Ada'), { code: 'P2025' });
    expect(sanitiseError(err).message).toBeUndefined();
  });

  it('truncates other messages and strips the message line from the stack', () => {
    const s = sanitiseError(new TypeError('x'.repeat(500)));
    expect(s.message).toHaveLength(200);
    expect(s.stack).not.toContain('xxxx');
  });

  it('handles non-errors', () => {
    expect(sanitiseError('boom +2348030000000')).toMatchObject({ type: 'Error' });
    expect(JSON.stringify(sanitiseError('boom +2348030000000'))).not.toContain('+234');
  });
});
