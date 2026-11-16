import { z } from 'zod';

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
    TRUST_PROXY: z.string().optional(),
    /** Payment gateway: the in-app mock (dev/test) or real Zibal. Production requires zibal. */
    PAYMENT_DRIVER: z.enum(['mock', 'zibal']).default('mock'),
    ZIBAL_MERCHANT: z.string().min(1).optional(),
    ZIBAL_BASE_URL: z.string().url().default('https://gateway.zibal.ir'),
    /** SMS: the Redis-backed mock (dev/test) or real Kavenegar. Production requires kavenegar. */
    SMS_DRIVER: z.enum(['mock', 'kavenegar']).default('mock'),
    KAVENEGAR_API_KEY: z.string().min(1).optional(),
    KAVENEGAR_OTP_TEMPLATE: z.string().min(1).optional(),
    KAVENEGAR_SENDER: z.string().min(1).optional(),
    KAVENEGAR_BASE_URL: z.string().url().default('https://api.kavenegar.com'),
  })
  .superRefine((e, ctx) => {
    const need = (key: keyof typeof e, why: string) => {
      if (!e[key]) ctx.addIssue({ code: 'custom', path: [key], message: why });
    };
    if (e.NODE_ENV === 'production') {
      if (e.PAYMENT_DRIVER !== 'zibal') ctx.addIssue({ code: 'custom', path: ['PAYMENT_DRIVER'], message: 'must be zibal in production' });
      if (e.SMS_DRIVER !== 'kavenegar') ctx.addIssue({ code: 'custom', path: ['SMS_DRIVER'], message: 'must be kavenegar in production' });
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
