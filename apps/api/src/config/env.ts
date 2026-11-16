import { z } from 'zod';

const EnvSchema = z.object({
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
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;
export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error('Invalid environment: ' + JSON.stringify(parsed.error.flatten().fieldErrors));
    }
    cached = parsed.data;
  }
  return cached;
}
