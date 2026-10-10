import { randomBytes } from 'node:crypto';

export function createSlug(value: string, fallback = 'workspace'): string {
  const base = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = randomBytes(4).toString('hex');
  return `${base || fallback}-${suffix}`;
}
