import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Loads the git-ignored repo-root .env into process.env (existing variables win).
 * `process.loadEnvFile` does NOT work inside Jest's sandboxed `process`, which silently made integration
 * specs fall back to the default ports (27017/6379) that may belong to other projects. Parsing it by hand does.
 */
export function loadTestEnv(): void {
  let text: string;
  try {
    text = readFileSync(resolve(__dirname, '../../../../.env'), 'utf8');
  } catch {
    return; // rely on the process environment
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith('#')) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    process.env[m[1]] ??= v;
  }
}

/** Integration specs must never guess a connection string: a wrong default can hit another project's data. */
export function requireEnv(name: 'MONGO_URI' | 'REDIS_URL'): string {
  loadTestEnv();
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (create the git-ignored .env, see CLAUDE.md)`);
  return v;
}
