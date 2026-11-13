/* Seeds provinces, cities and sports. Run: pnpm --filter api seed:geo [--allow-production]. Uses MONGO_URI from the environment (or the repo .env). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { loadEnv } from '../config/env';
import { seedGeo } from './geo-seed';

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

async function main(): Promise<void> {
  loadDotEnv();
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--allow-production')) {
    throw new Error('refusing to seed with NODE_ENV=production without --allow-production');
  }
  const uri = loadEnv(process.env).MONGO_URI;
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 }).asPromise();
  try {
    const report = await seedGeo(conn);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await conn.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
