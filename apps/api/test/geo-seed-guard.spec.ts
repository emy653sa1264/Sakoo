import { checkSeedTarget, dbNameOf } from '../src/geo/seed-guard';

describe('seed target guard', () => {
  const uri = (db: string) => `mongodb://localhost:27117/${db}?replicaSet=rs0&directConnection=true`;
  it('extracts the database name', () => {
    expect(dbNameOf(uri('sakko'))).toBe('sakko');
    expect(dbNameOf('mongodb://u:p@a:1,b:2/sakko_prod?x=1')).toBe('sakko_prod');
    expect(dbNameOf('mongodb://localhost')).toBe('');
  });
  it('allows sakko* databases outside production', () => {
    expect(checkSeedTarget({ uri: uri('sakko'), nodeEnv: 'development', args: [] })).toEqual({ ok: true, dbName: 'sakko' });
    expect(checkSeedTarget({ uri: uri('sakko_staging'), nodeEnv: undefined, args: [] }).ok).toBe(true);
  });
  it('refuses other database names unless --allow-db-name', () => {
    expect(checkSeedTarget({ uri: uri('other'), nodeEnv: 'development', args: [] })).toMatchObject({ ok: false });
    expect(checkSeedTarget({ uri: uri(''), nodeEnv: 'development', args: [] })).toMatchObject({ ok: false });
    expect(checkSeedTarget({ uri: uri('other'), nodeEnv: 'development', args: ['--allow-db-name'] }).ok).toBe(true);
  });
  it('refuses production unless --allow-production', () => {
    expect(checkSeedTarget({ uri: uri('sakko'), nodeEnv: 'production', args: [] })).toMatchObject({ ok: false });
    expect(checkSeedTarget({ uri: uri('sakko'), nodeEnv: 'production', args: ['--allow-production'] }).ok).toBe(true);
    expect(checkSeedTarget({ uri: uri('other'), nodeEnv: 'production', args: ['--allow-production'] }).ok).toBe(false);
  });
});
