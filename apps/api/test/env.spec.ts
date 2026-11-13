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
});
