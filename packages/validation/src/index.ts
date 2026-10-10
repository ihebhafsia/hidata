import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('healthy'),
  service: z.string().min(1),
  version: z.string().min(1),
});

export const readinessCheckSchema = z.object({
  status: z.enum(['up', 'down']),
  detail: z.string().nullable(),
  latency_ms: z.number().nonnegative().optional(),
});

export const readinessResponseSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  service: z.string().min(1),
  version: z.string().min(1),
  checks: z.record(z.string(), readinessCheckSchema),
});

export const apiErrorResponseSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    request_id: z.string().min(1),
    details: z.record(z.string(), z.unknown()).nullable(),
  }),
});

export const workspaceRoleSchema = z.enum(['OWNER', 'ADMIN', 'ANALYST', 'VIEWER']);
export const datasetStatusSchema = z.enum(['UPLOADING', 'QUEUED', 'PROCESSING', 'READY', 'FAILED']);
export const datasetFileExtensionSchema = z.enum(['.csv', '.xlsx']);
export const datasetProfileStatusSchema = z.enum(['QUEUED', 'PROCESSING', 'READY', 'FAILED']);
export const datasetInferredTypeSchema = z.enum([
  'EMPTY',
  'BOOLEAN',
  'INTEGER',
  'NUMBER',
  'DATE',
  'DATETIME',
  'STRING',
]);

export const uploadDatasetFieldsSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
});

export const registerRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(320),
  password: z.string().min(12).max(128),
});

export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  password: z.string().max(128),
});

export const forgotPasswordRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
});

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(32).max(512),
  password: z.string().min(12).max(128),
});

export const createWorkspaceRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export const createProjectRequestSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2_000).optional(),
});
