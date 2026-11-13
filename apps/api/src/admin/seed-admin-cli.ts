/* Creates/updates the initial super_admin. Run: pnpm --filter api seed:admin [--allow-production] [--allow-db-name]
 * Reads INITIAL_ADMIN_* and MONGO_URI from the environment (or the repo .env). Prints only the user id; never the password. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { checkSeedTarget } from '../geo/seed-guard';
import { backfillSearchNames, seedAdmin, SeedAdminError, validateSeedAdminInput } from './seed-admin';

function loadDotEnv(): void {
  try {
    for (const line of readFileSync(resolve(__dirname, '../../../../.env'), 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !line.trimStart().startsWith('#')) process.env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {
    /* rely on the process environment */
  }
}

export async function main(env: NodeJS.ProcessEnv, args: readonly string[]): Promise<string> {
  const input = {
    nationalId: env.INITIAL_ADMIN_NATIONAL_ID,
    mobile: env.INITIAL_ADMIN_MOBILE,
    password: env.INITIAL_ADMIN_PASSWORD,
    firstName: env.INITIAL_ADMIN_FIRST_NAME,
    lastName: env.INITIAL_ADMIN_LAST_NAME,
    forcePassword: env.INITIAL_ADMIN_FORCE_PASSWORD === '1',
  };
  validateSeedAdminInput(input); // refuse before touching anything
  const uri = env.MONGO_URI;
  if (!uri) throw new SeedAdminError('MONGO_URI is not set');
  const check = checkSeedTarget({ uri, nodeEnv: env.NODE_ENV, args });
  if (!check.ok) throw new SeedAdminError(check.reason);
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000, runtimeAdapters: { os: require('node:os') } }).asPromise();
  try {
    const id = await seedAdmin(conn, input);
    await backfillSearchNames(conn);
    return id;
  } finally {
    await conn.close();
  }
}

/** Runs the seed and reports to the given streams: the user id on stdout, a short secret-free message on stderr. Returns the exit code. */
export async function run(
  env: NodeJS.ProcessEnv,
  args: readonly string[],
  out: { write(s: string): unknown } = process.stdout,
  err: { write(s: string): unknown } = process.stderr,
): Promise<number> {
  try {
    out.write(`${await main(env, args)}\n`);
    return 0;
  } catch (e) {
    err.write(`${e instanceof SeedAdminError ? e.message : 'seed:admin failed'}\n`);
    return 1;
  }
}

if (require.main === module) {
  loadDotEnv();
  run(process.env, process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
