import { runtimeEnvironmentSchema, validateEnvironment, z } from '@hidata/config';

const apiEnvironmentSchema = z
  .object({
    NODE_ENV: runtimeEnvironmentSchema.default('development'),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
    API_VERSION: z.string().min(1).default('0.1.0'),
    DATABASE_URL: z.string().url().startsWith('postgresql://'),
    REDIS_URL: z.string().url().startsWith('redis://'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.string().url()).min(1)),
    HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(2_000),
    RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3_600).default(60),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).max(10_000).default(300),
    AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(3).max(1_000).default(20),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ISSUER: z.string().min(1).default('hidata-api'),
    JWT_AUDIENCE: z.string().min(1).default('hidata-web'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3_600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
    ANALYTICS_URL: z.string().url().default('http://localhost:8001'),
    ANALYTICS_SERVICE_TOKEN: z.string().min(32),
    ANALYTICS_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(120_000).default(15_000),
    DATASET_MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .min(1_024)
      .max(100 * 1_024 * 1_024)
      .default(25 * 1_024 * 1_024),
    OBJECT_STORAGE_ENDPOINT: z.string().url().default('http://localhost:9000'),
    OBJECT_STORAGE_REGION: z.string().min(1).default('us-east-1'),
    OBJECT_STORAGE_BUCKET: z
      .string()
      .min(3)
      .max(63)
      .regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/)
      .default('hidata-originals'),
    OBJECT_STORAGE_ACCESS_KEY: z.string().min(3),
    OBJECT_STORAGE_SECRET_KEY: z.string().min(8),
    OBJECT_STORAGE_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    OBJECT_STORAGE_AUTO_CREATE_BUCKET: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    AI_PROVIDER: z.enum(['local', 'openai-compatible']).default('local'),
    AI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
    AI_MODEL: z.string().min(1).default('gpt-4.1-mini'),
    AI_API_KEY: z.string().default(''),
  })
  .superRefine((environment, context) => {
    const localOrigins = environment.CORS_ORIGINS.every(
      (origin) => new URL(origin).hostname === 'localhost',
    );
    if (environment.NODE_ENV === 'production' && !localOrigins && !environment.COOKIE_SECURE) {
      context.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      });
    }
    if (environment.AI_PROVIDER === 'openai-compatible' && environment.AI_API_KEY.length < 8) {
      context.addIssue({
        code: 'custom',
        path: ['AI_API_KEY'],
        message: 'AI_API_KEY is required for the configured provider',
      });
    }
  });

export type ApiEnvironment = z.output<typeof apiEnvironmentSchema>;

export function validateApiEnvironment(source: Record<string, unknown>): ApiEnvironment {
  return validateEnvironment('API', apiEnvironmentSchema, source);
}
