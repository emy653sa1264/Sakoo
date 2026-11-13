import mongoose, { Connection } from 'mongoose';

/** Connects to the dev replica set on a throwaway DB. The driver's dynamic import('os') breaks under Jest, hence runtimeAdapters. */
export function connectTestMongo(dbName: string): Promise<Connection> {
  const uri = (process.env.MONGO_URI ?? 'mongodb://localhost:27017/sakko').replace(/\/[^/?]*\?/, `/${dbName}?`);
  return mongoose
    .createConnection(uri, { serverSelectionTimeoutMS: 3000, runtimeAdapters: { os: require('node:os') } })
    .asPromise();
}
