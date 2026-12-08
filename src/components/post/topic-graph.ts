// The example topic graph shared by the animated walkthroughs on the documentation_that_keeps_itself_current
// post (GraphQueries, RootToExplanation, MergeCuration), so readers see the same scene in each one.
// Its look lives in topic-graph.css; the player is src/components/figure/walkthrough.ts.

export const CH = 7.4, H = 26;

const spots = [
  { id: 'auth', x: 70, y: 46 },
  { id: 'orders', x: 84, y: 150 },
  { id: 'checkout', x: 200, y: 165 },
  { id: 'pricing', x: 360, y: 64 },
  { id: 'invoices', x: 420, y: 150 },
  { id: 'payments', x: 370, y: 240 },
  { id: 'refunds', x: 96, y: 262 },
  { id: 'shipping', x: 236, y: 300 },
];
export type GraphNode = { id: string; x: number; y: number; w: number };
export const nodes: GraphNode[] = spots.map(n => ({ ...n, w: Math.round(n.id.length * CH + 22) }));
export const at = (id: string) => nodes.find(n => n.id === id)!;

/** part-of lines, child first: the shape of the graph */
export const partOf: [string, string][] = [['checkout', 'orders'], ['refunds', 'orders'], ['shipping', 'orders'], ['invoices', 'payments']];
