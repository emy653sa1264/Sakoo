module.exports = {
  rootDir: '.',
  testRegex: 'test/[^/]*[.]spec[.]ts$',
  transform: { '^.+\.ts$': 'ts-jest' },
  testEnvironment: 'node',
  testTimeout: 20000,
};
