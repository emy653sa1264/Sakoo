import { z } from 'zod';

// Compose/Docker templates often write `KEY=` for unset values: treat '' as unset.
const opt = <T extends z.ZodTypeAny>(t: T) => z.preprocess((v) => (v === '' ? undefined : v), t.optional());

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(3000),
    MONGO_URI: z.string().min(1),
    REDIS_URL: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    UPLOAD_DIR: z.string().default('./uploads'),
    SUPER_ADMIN_MOBILE: z.string().min(11),
    SUPER_ADMIN_PASSWORD: z.string().min(8),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),
    /** Express trust proxy: false (default), true, a hop count, or an address list. See main.config.ts. */
    TRUST_PROXY: opt(z.string()),
    /** Payment gateway: the in-app mock (dev/test) or real Zibal. Production requires zibal. */
    PAYMENT_DRIVER: z.enum(['mock', 'zibal']).default('mock'),
    ZIBAL_MERCHANT: opt(z.string().min(1)),
    ZIBAL_BASE_URL: z.string().url().default('https://gateway.zibal.ir'),
    /** SMS: the Redis-backed mock (dev/test) or real Kavenegar. Production requires kavenegar. */
    SMS_DRIVER: z.enum(['mock', 'kavenegar']).default('mock'),
    KAVENEGAR_API_KEY: opt(z.string().min(1)),
    KAVENEGAR_OTP_TEMPLATE: opt(z.string().min(1)),
    KAVENEGAR_SENDER: opt(z.string().min(1)),
    KAVENEGAR_BASE_URL: z.string().url().default('https://api.kavenegar.com'),
  })
  .superRefine((e, ctx) => {
    const need = (key: keyof typeof e, why: string) => {
      if (!e[key]) ctx.addIssue({ code: 'custom', path: [key], message: why });
    };
    if (e.NODE_ENV === 'production') {
      if (e.PAYMENT_DRIVER !== 'zibal') ctx.addIssue({ code: 'custom', path: ['PAYMENT_DRIVER'], message: 'must be zibal in production' });
      if (e.SMS_DRIVER !== 'kavenegar') ctx.addIssue({ code: 'custom', path: ['SMS_DRIVER'], message: 'must be kavenegar in production' });
      // "zibal" is the sandbox merchant: its verify reports success without real money.
      if (e.ZIBAL_MERCHANT === 'zibal') ctx.addIssue({ code: 'custom', path: ['ZIBAL_MERCHANT'], message: 'the sandbox merchant is not allowed in production' });
      // The gateway sends the payer back to WEB_ORIGIN; it must be the public https site.
      let origin: URL | null = null;
      try {
        origin = new URL(e.WEB_ORIGIN);
      } catch {
        /* reported below */
      }
      if (!origin || origin.protocol !== 'https:' || ['localhost', '127.0.0.1'].includes(origin.hostname)) {
        ctx.addIssue({ code: 'custom', path: ['WEB_ORIGIN'], message: 'must be the public https origin in production' });
      }
      // The .env.example values are public: anyone could mint tokens or sign in as the super admin.
      for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
        if (e[key].startsWith('change-me')) ctx.addIssue({ code: 'custom', path: [key], message: 'replace the example secret in production' });
      }
      if (e.JWT_ACCESS_SECRET === e.JWT_REFRESH_SECRET) {
        ctx.addIssue({ code: 'custom', path: ['JWT_REFRESH_SECRET'], message: 'must differ from JWT_ACCESS_SECRET' });
      }
      if (e.SUPER_ADMIN_PASSWORD === 'Seko@1234' || e.SUPER_ADMIN_PASSWORD.length < 12) {
        ctx.addIssue({ code: 'custom', path: ['SUPER_ADMIN_PASSWORD'], message: 'use a unique password of 12+ characters in production' });
      }
    }
    if (e.PAYMENT_DRIVER === 'zibal') need('ZIBAL_MERCHANT', 'required when PAYMENT_DRIVER=zibal');
    if (e.SMS_DRIVER === 'kavenegar') {
      need('KAVENEGAR_API_KEY', 'required when SMS_DRIVER=kavenegar');
      need('KAVENEGAR_OTP_TEMPLATE', 'required when SMS_DRIVER=kavenegar');
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Validates an environment object; throws listing the offending keys. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error('Invalid environment: ' + JSON.stringify(parsed.error.flatten().fieldErrors));
  }
  return parsed.data;
}

let cached: Env | undefined;
export function env(): Env {
  if (!cached) cached = parseEnv(process.env);
  return cached;
}
