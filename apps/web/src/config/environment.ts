import { runtimeEnvironmentSchema, validateEnvironment, z } from '@hidata/config';

const webEnvironmentSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:3001/api'),
  NEXT_PUBLIC_APP_ENV: runtimeEnvironmentSchema.default('development'),
});

export type WebEnvironment = z.output<typeof webEnvironmentSchema>;

export function getWebEnvironment(): WebEnvironment {
  return validateEnvironment('web', webEnvironmentSchema, {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  });
}
