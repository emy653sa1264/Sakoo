import { randomBytes } from 'node:crypto';
import mongoose, { Connection } from 'mongoose';
import { requireEnv } from './env';

export const TEST_DB_PREFIX = 'itest_';

export function assertTestDbName(name: string): void {
  if (!name.startsWith(TEST_DB_PREFIX) || !/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error('refusing to use a non-throwaway test database name');
  }
}

/** Rewrites the database in a mongodb URI (credentials, multi-host, query string all preserved; path and query optional). */
export function rewriteDbName(uri: string, dbName: string): string {
  assertTestDbName(dbName);
  const m = /^(mongodb(?:\+srv)?:\/\/[^/?]+)(?:\/[^?]*)?(\?.*)?$/.exec(uri);
  if (!m) throw new Error('unsupported MONGO_URI shape');
  return `${m[1]}/${dbName}${m[2] ?? ''}`;
}

export function uniqueTestDbName(label: string): string {
  return `${TEST_DB_PREFIX}${label}_${process.pid}_${randomBytes(3).toString('hex')}`;
}

/** Connects to the dev replica set on a throwaway DB. The driver's dynamic import('os') breaks under Jest, hence runtimeAdapters. */
export function connectTestMongo(label: string): Promise<Connection> {
  const dbName = uniqueTestDbName(label);
  const uri = rewriteDbName(requireEnv('MONGO_URI'), dbName);
  return mongoose
    .createConnection(uri, { serverSelectionTimeoutMS: 3000, runtimeAdapters: { os: require('node:os') } })
    .asPromise();
}

/** Drops the database only if it is a throwaway one, then closes the connection. */
export async function dropTestDb(conn: Connection): Promise<void> {
  try {
    assertTestDbName(conn.db!.databaseName);
    await conn.dropDatabase();
  } finally {
    await conn.close();
  }
}
