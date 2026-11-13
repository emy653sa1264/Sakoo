export interface SeedTargetInput {
  uri: string;
  nodeEnv: string | undefined;
  args: readonly string[];
}
export type SeedTargetCheck = { ok: true; dbName: string } | { ok: false; reason: string };

/** Database name of a mongodb URI ('' when the URI has none). */
export function dbNameOf(uri: string): string {
  const m = /^mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]*)/.exec(uri);
  return m ? decodeURIComponent(m[1]) : '';
}

/** Pure guard for the seed CLI: production needs --allow-production; the database name must start with "sakko" unless --allow-db-name. */
export function checkSeedTarget({ uri, nodeEnv, args }: SeedTargetInput): SeedTargetCheck {
  const dbName = dbNameOf(uri);
  if (nodeEnv === 'production' && !args.includes('--allow-production')) {
    return { ok: false, reason: 'refusing to seed with NODE_ENV=production without --allow-production' };
  }
  if (!dbName.startsWith('sakko') && !args.includes('--allow-db-name')) {
    return { ok: false, reason: `refusing to seed database "${dbName}": its name must start with "sakko" (or pass --allow-db-name)` };
  }
  return { ok: true, dbName };
}
