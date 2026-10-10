import { z } from 'zod';

export const runtimeEnvironmentSchema = z.enum(['development', 'test', 'staging', 'production']);

export class EnvironmentValidationError extends Error {
  public constructor(scope: string, issues: readonly z.core.$ZodIssue[]) {
    const summary = issues
      .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
      .join('; ');
    super(`Invalid ${scope} configuration: ${summary}`);
    this.name = 'EnvironmentValidationError';
  }
}

export function validateEnvironment<TSchema extends z.ZodType>(
  scope: string,
  schema: TSchema,
  source: Record<string, unknown>,
): z.output<TSchema> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvironmentValidationError(scope, result.error.issues);
  }
  return result.data;
}

export { z };
