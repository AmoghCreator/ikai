import type { Node, Edge } from '../schema/types.js';

/**
 * Strongly Connected Components — Tarjan's algorithm — T077
 *
 * Returns an array of SCCs, each SCC is an array of node IDs.
 * A true SCC with size > 1 indicates a cycle.
 */
export function findSCCs(nodes: Node[], edges: Edge[]): string[][] {
  const ids = nodes.map((n) => n.id);
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]));

  for (const e of edges) {
    if (adj.has(e.from_node)) {
      adj.get(e.from_node)!.push(e.to_node);
    }
  }

  const index = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Map<string, boolean>(ids.map((id) => [id, false]));
  const stack: string[] = [];
  const sccs: string[][] = [];
  let counter = 0;

  function strongConnect(v: string): void {
    index.set(v, counter);
    lowlink.set(v, counter);
    counter++;
    stack.push(v);
    onStack.set(v, true);

    for (const w of adj.get(v) ?? []) {
      if (!index.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.get(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, index.get(w)!));
      }
    }

    if (lowlink.get(v) === index.get(v)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.set(w, false);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc);
    }
  }

  for (const v of ids) {
    if (!index.has(v)) {
      strongConnect(v);
    }
  }

  return sccs;
}
