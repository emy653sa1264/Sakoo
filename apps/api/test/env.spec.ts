import { loadEnv } from '../src/config/env';

const complete = {
  MONGO_URI: 'mongodb://localhost:27017/sakko?replicaSet=rs0&directConnection=true',
  REDIS_URL: 'redis://localhost:6379',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_ACCESS_KEY: 'a',
  S3_SECRET_KEY: 'b',
  JWT_ACCESS_SECRET: 'c',
  JWT_REFRESH_SECRET: 'd',
  ZIBAL_MERCHANT: 'zibal',
  KAVENEGAR_API_KEY: 'k',
};

describe('loadEnv', () => {
  it('throws naming MONGO_URI when empty', () => {
    expect(() => loadEnv({})).toThrow(/MONGO_URI/);
  });
  it('returns typed env for a complete config', () => {
    const env = loadEnv(complete);
    expect(env.MONGO_URI).toBe(complete.MONGO_URI);
    expect(env.PORT).toBe(3000);
  });

  it('defaults the new fields', () => {
    const env = loadEnv(complete);
    expect(env.NODE_ENV).toBe('development');
    expect(env.S3_BUCKET).toBe('sakko-private');
    expect(env.S3_REGION).toBe('us-east-1');
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
    expect(env.SMS_PROVIDER).toBe('fake');
    expect(env.INITIAL_ADMIN_MOBILE).toBeUndefined();
  });
  it('blank INITIAL_ADMIN_* values (as in .env.example) mean "not set"; FORCE_PASSWORD only accepts 0 or 1', () => {
    const blank = Object.fromEntries(
      ['NATIONAL_ID', 'MOBILE', 'PASSWORD', 'FIRST_NAME', 'LAST_NAME', 'FORCE_PASSWORD'].map((k) => [`INITIAL_ADMIN_${k}`, '']),
    );
    const env = loadEnv({ ...complete, ...blank });
    expect(env.INITIAL_ADMIN_PASSWORD).toBeUndefined();
    expect(env.INITIAL_ADMIN_FORCE_PASSWORD).toBeUndefined();
    expect(() => loadEnv({ ...complete, INITIAL_ADMIN_FORCE_PASSWORD: 'yes' })).toThrow(/INITIAL_ADMIN_FORCE_PASSWORD/);
  });
  it('rejects placeholder JWT secrets in production', () => {
    expect(() => loadEnv({ ...complete, NODE_ENV: 'production', JWT_ACCESS_SECRET: 'change-me-access' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });
  it('rejects short JWT secrets in production', () => {
    expect(() => loadEnv({ ...complete, NODE_ENV: 'production' })).toThrow(/JWT_ACCESS_SECRET/);
  });
  it('rejects change-me and Dummy-prefixed secrets even at 32+ chars, and a weak refresh secret alone', () => {
    const strong = 'q7Gx2mZp9LwK4vRt8NsB1cYd6HjF3aUe';
    const prod = { ...complete, NODE_ENV: 'production', JWT_ACCESS_SECRET: strong, JWT_REFRESH_SECRET: strong };
    expect(() => loadEnv({ ...prod, JWT_ACCESS_SECRET: 'change-me-' + 'x'.repeat(30) })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadEnv({ ...prod, JWT_ACCESS_SECRET: 'Dummy' + 'x'.repeat(30) })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadEnv({ ...prod, JWT_REFRESH_SECRET: 'short' })).toThrow(/JWT_REFRESH_SECRET/);
    expect(() => loadEnv({ ...prod, JWT_REFRESH_SECRET: 'Dummy' + 'x'.repeat(30) })).toThrow(/JWT_REFRESH_SECRET/);
  });
  it('accepts strong JWT secrets in production', () => {
    const strong = {
      ...complete,
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'q7Gx2mZp9LwK4vRt8NsB1cYd6HjF3aUe',
      JWT_REFRESH_SECRET: 'Z5nVb0XcM8rTq2LkW9yHp4JdS7gFa1Eu',
    };
    expect(loadEnv(strong).NODE_ENV).toBe('production');
  });
  it('accepts change-me secrets in development', () => {
    expect(loadEnv({ ...complete, JWT_ACCESS_SECRET: 'change-me-access' }).JWT_ACCESS_SECRET).toBe('change-me-access');
  });
});
