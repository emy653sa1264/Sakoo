// Exports the API's OpenAPI document (no listener, no Docker needed) and generates TS types.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const pkg = resolve(root, 'packages/contract');
const api = resolve(root, 'apps/api');
process.env.NODE_ENV = 'development'; // build and OpenAPI export must not depend on the caller's shell
const shell = process.platform === 'win32';

execFileSync('pnpm', ['--filter', 'api', 'build'], { cwd: root, stdio: 'inherit', shell });

// Dummy values only where unset; unreachable ports so nothing connects.
const dummies = {
  MONGO_URI: 'mongodb://127.0.0.1:1/sakko?directConnection=true',
  REDIS_URL: 'redis://127.0.0.1:1',
  S3_ENDPOINT: 'http://127.0.0.1:1',
  S3_ACCESS_KEY: 'dummy',
  S3_SECRET_KEY: 'dummy',
  JWT_ACCESS_SECRET: 'dummy-access-secret',
  JWT_REFRESH_SECRET: 'dummy-refresh-secret',
  ZIBAL_MERCHANT: 'dummy',
  KAVENEGAR_API_KEY: 'dummy',
};
for (const [k, v] of Object.entries(dummies)) process.env[k] ??= v;

const require = createRequire(import.meta.url);
require(resolve(api, 'node_modules/reflect-metadata'));
const { NestFactory } = require(resolve(api, 'node_modules/@nestjs/core'));
const { AppModule } = require(resolve(api, 'dist/app.module.js'));
const { configureApp } = require(resolve(api, 'dist/configure-app.js'));
const { loadEnv } = require(resolve(api, 'dist/config/env.js'));
const { createOpenApiDocument } = require(resolve(api, 'dist/openapi.js'));

const app = await NestFactory.create(AppModule, { logger: false });
try {
  configureApp(app, loadEnv(process.env));
  const doc = createOpenApiDocument(app);
  writeFileSync(resolve(pkg, 'openapi.json'), JSON.stringify(doc, null, 2) + '\n');
} finally {
  await app.close();
}

execFileSync(
  'pnpm',
  ['exec', 'openapi-typescript', 'openapi.json', '-o', 'src/generated/schema.d.ts'],
  { cwd: pkg, stdio: 'inherit', shell },
);
process.exit(0);
