import type { StoreRouter } from '../store/index.js';
import type { Node } from '../schema/types.js';

export interface ProposalResult {
  proposal_node_id: string;
  proposal_edge_id: string;
  message: string;
}

/**
 * Proposal creation — T057
 * When a write to an unowned namespace is intercepted, create a proposal node
 * in the actor's namespace + proposes_change_to edge to the target.
 */
export async function createProposal(
  store: StoreRouter,
  actorUsername: string,
  actorNamespace: string,
  targetNodeId: string,
  proposedChange: Partial<Node>,
  changeDescription: string,
): Promise<ProposalResult> {
  const now = new Date().toISOString();

  // Create proposal node in actor's own namespace
  const proposalNodeResult = await store.createNode({
    namespace: actorNamespace,
    type: 'claim',
    title: `Proposal: ${changeDescription}`,
    body: `## Proposed Change\n\n${JSON.stringify(proposedChange, null, 2)}\n\n**Status**: OPEN`,
    sources: [],
    confidence: 1.0,
    authority: actorUsername,
    last_confirmed_at: now,
  });

  if (!proposalNodeResult.data) {
    throw new Error(`Failed to create proposal node: ${proposalNodeResult.error?.message}`);
  }

  const proposalNode = proposalNodeResult.data;

  // Create proposes_change_to edge
  const edgeResult = await store.createEdge({
    from_node: proposalNode.id,
    to_node: targetNodeId,
    type: 'proposes_change_to',
    weight: 1.0,
    authored_by: actorUsername,
    namespace: actorNamespace,
  });

  if (!edgeResult.data) {
    throw new Error(`Failed to create proposal edge: ${edgeResult.error?.message}`);
  }

  return {
    proposal_node_id: proposalNode.id,
    proposal_edge_id: edgeResult.data.id,
    message: `Proposal created in ${actorNamespace}. Run 'ikai propose accept ${proposalNode.id}' to apply.`,
  };
}
