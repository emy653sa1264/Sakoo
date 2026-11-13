import type { ConnectOptions } from 'mongoose';

/** Single source of mongoose connect options: used by MongooseModule.forRoot AND the retry path. */
export const mongoOptions: ConnectOptions = {
  serverSelectionTimeoutMS: 2000,
};
