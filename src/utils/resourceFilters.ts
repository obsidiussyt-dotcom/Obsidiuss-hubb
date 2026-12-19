import type { Resource } from '../types';

const ADMIN_AUTHOR_IDS = new Set(['local_admin', 'admin', 'obsidiuss']);

/**
 * Returns true only for official resources published by an administrator.
 * Community-submitted files belong in Public Uploads rather than Downloads.
 */
export function isAdminUploadedResource(resource: Resource): boolean {
  const authorId = (resource.authorId || '').trim().toLowerCase();
  if (!authorId) return false;
  return ADMIN_AUTHOR_IDS.has(authorId) || authorId.startsWith('admin_');
}
