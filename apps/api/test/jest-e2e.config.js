/** Integration tests: real PostgreSQL (alarina_test database; see setup-env.ts), mock providers. */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.e2e-spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/setup-env.ts'],
  globalSetup: '<rootDir>/global-setup.ts',
  // Every test account adds a photo on sign-in (ADR 0069), which takes a moment on a busy machine.
  testTimeout: 60000,
};
