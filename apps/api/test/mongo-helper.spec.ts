import { assertTestDbName, dropTestDb, rewriteDbName, uniqueTestDbName } from './helpers/mongo';

describe('test mongo helper', () => {
  const db = 'itest_x_1_abc';
  it.each([
    ['mongodb://localhost:27017/sakko?replicaSet=rs0&directConnection=true', `mongodb://localhost:27017/${db}?replicaSet=rs0&directConnection=true`],
    ['mongodb://localhost:27017/sakko', `mongodb://localhost:27017/${db}`],
    ['mongodb://localhost:27017/', `mongodb://localhost:27017/${db}`],
    ['mongodb://localhost:27017', `mongodb://localhost:27017/${db}`],
    ['mongodb://localhost:27017/?directConnection=true', `mongodb://localhost:27017/${db}?directConnection=true`],
    ['mongodb://u:p%40ss@h1:1,h2:2/prod?authSource=admin', `mongodb://u:p%40ss@h1:1,h2:2/${db}?authSource=admin`],
  ])('rewrites %s', (src, want) => {
    expect(rewriteDbName(src, db)).toBe(want);
  });

  it('rejects non-throwaway names before anything connects', () => {
    expect(() => rewriteDbName('mongodb://localhost/sakko', 'sakko')).toThrow();
    expect(() => assertTestDbName('itest_ok_1')).not.toThrow();
    expect(() => assertTestDbName('itest_a/b')).toThrow();
    expect(() => rewriteDbName('http://x/y', db)).toThrow();
  });

  it('unique names carry the prefix', () => {
    expect(uniqueTestDbName('users')).toMatch(/^itest_users_\d+_[0-9a-f]{6}$/);
  });

  it('dropTestDb refuses a real database name and never drops it', async () => {
    const dropDatabase = jest.fn();
    const close = jest.fn();
    await expect(dropTestDb({ db: { databaseName: 'sakko' }, dropDatabase, close } as never)).rejects.toThrow();
    expect(dropDatabase).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
});
