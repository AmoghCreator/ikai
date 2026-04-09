import type { StoreRouter } from '../store/index.js';
import type { AuthorityTier } from '../schema/types.js';
import { extractNamespaceOwner } from '../schema/validation.js';

/**
 * Authority enforcer — T025
 * Given current user and target namespace, return the authority tier.
 * OWNER → immediate write
 * COLLABORATOR → write via grant
 * READ_ONLY → has read grant or subscriber
 * DENIED → no access
 */
export async function checkAuthority(
  store: StoreRouter,
  username: string,
  namespace: string,
): Promise<AuthorityTier> {
  // Owner check
  const owner = extractNamespaceOwner(namespace);
  if (owner === `@${username}`) return 'OWNER';

  // Grant check
  const grantsResult = await store.getGrantsForUser(username);
  if (grantsResult.data) {
    for (const grant of grantsResult.data) {
      if (grant.namespace === namespace) {
        if (grant.permission === 'write') return 'COLLABORATOR';
        if (grant.permission === 'read') return 'READ_ONLY';
      }
    }
  }

  return 'DENIED';
}

export function isWriteAllowed(tier: AuthorityTier): boolean {
  return tier === 'OWNER' || tier === 'COLLABORATOR';
}
