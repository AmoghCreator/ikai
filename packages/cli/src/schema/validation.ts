// Namespace validation utilities
export const NAMESPACE_PATTERN = /^@[a-z0-9_-]+\/[a-z0-9_-]+$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidNamespace(namespace: string): boolean {
  return NAMESPACE_PATTERN.test(namespace);
}

export function namespaceError(namespace: string): string {
  // Build a helpful suggestion: if it looks like "owner/project" or just "project", prefix @
  const stripped = namespace.toLowerCase().replace(/[^a-z0-9_\-/]/g, '-').replace(/^-+/, '');
  const suggestion = stripped.includes('/') ? `@${stripped}` : `@you/${stripped}`;
  return `Invalid namespace "${namespace}". Must be lowercase @owner/project (e.g. ${suggestion}).`;
}

export function isValidUuid(id: string): boolean {
  return UUID_PATTERN.test(id);
}

export function isValidWeight(value: number): boolean {
  return value >= 0.0 && value <= 1.0;
}

export function extractNamespaceOwner(namespace: string): string {
  return namespace.split('/')[0] ?? '';
}
