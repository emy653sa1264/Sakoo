import { z } from 'zod';

const blankToUndefined = <T extends z.ZodType>(t: T) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), t);

const schema = z
  .object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGO_URI: z.string().min(1),
  REDIS_URL: z.string().min(1),
  S3_ENDPOINT: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  ZIBAL_MERCHANT: z.string().min(1),
  KAVENEGAR_API_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1).default('sakko-private'),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  // Number of reverse-proxy hops in front of the API whose X-Forwarded-For is trusted (0 = use the socket address).
  TRUST_PROXY_HOPS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(0).max(3).default(1),
  ),
  KAVENEGAR_OTP_TEMPLATE: blankToUndefined(z.string().min(1).default('sakko-otp')),
  SMS_PROVIDER: z.enum(['fake', 'kavenegar']).default('fake'),
  // Blank (as in .env.example) means "not set". Only `pnpm seed:admin` uses these; the API itself never reads them.
  INITIAL_ADMIN_NATIONAL_ID: blankToUndefined(z.string().min(1).optional()),
  INITIAL_ADMIN_MOBILE: blankToUndefined(z.string().min(1).optional()),
  INITIAL_ADMIN_PASSWORD: blankToUndefined(z.string().min(1).optional()),
  INITIAL_ADMIN_FIRST_NAME: blankToUndefined(z.string().min(1).optional()),
  INITIAL_ADMIN_LAST_NAME: blankToUndefined(z.string().min(1).optional()),
  INITIAL_ADMIN_FORCE_PASSWORD: blankToUndefined(z.enum(['0', '1']).optional()),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== 'production') return;
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
      const val = v[key];
      if (val.length < 32 || /^(change-me|dummy)/i.test(val)) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'weak secret' });
      }
    }
  });

export type Env = z.infer<typeof schema>;

export function loadEnv(raw: Record<string, string | undefined>): Env {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((i) => String(i.path[0])))];
    throw new Error(`Invalid environment configuration; offending variables: ${names.join(', ')}`);
  }
  return result.data;
}
