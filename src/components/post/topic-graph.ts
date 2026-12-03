// The example topic graph shared by the animated figures on the from_concept_to_code_with_topic_graphs
// post (GraphQueries, RootToExplanation), so readers see the same graph in each one, plus the player
// that runs their stages. Their look lives in topic-graph.css.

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

/**
 * When each file arrives in a reading list: one topic at a time, `stagger` seconds apart, with a
 * `pause` between topics. Returns each file's delay and each topic's start and file count.
 */
export function readingTimes(files: { topic: string }[], { start = 0.4, stagger = 0.5, pause = 1.1 } = {}) {
  const order = [...new Set(files.map(f => f.topic))];
  const groups = order.map(topic => ({ topic, n: files.filter(f => f.topic === topic).length, start: 0 }));
  groups.reduce((t, g) => { g.start = t; return t + g.n * stagger + pause; }, start);
  const delays = files.map((f, i) => {
    const g = groups.find(g => g.topic === f.topic)!;
    return g.start + files.slice(0, i).filter(x => x.topic === f.topic).length * stagger;
  });
  return { delays, group: (id: string) => groups.find(g => g.topic === id) };
}

/**
 * Runs a figure's stages. The figure carries `data-stage` and an `at-<k>` class for every stage it
 * has reached, which its CSS reads. It plays once when scrolled into view (an optional intro first,
 * then each stage after its hold), the `.tg-dots` buttons jump to a stage, and `.fig-replay` starts
 * over. With reduced motion it shows the last stage. The markup should start on the last stage, so
 * the figure is complete without JS.
 */
export function playStages(fig: HTMLElement, opts: {
  holds: number[];
  intro?: (later: (ms: number, fn: () => void) => void, done: () => void) => void;
  onShow?: (stage: number, later: (ms: number, fn: () => void) => void) => void;
}) {
  const last = opts.holds.length;
  const dots = [...fig.querySelectorAll<HTMLButtonElement>('.tg-dots button')];
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timers: number[] = [];
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, reduce() ? 0 : ms)); };

  const show = (s: number) => {
    fig.dataset.stage = String(s);
    for (let k = 1; k <= last; k++) fig.classList.toggle(`at-${k}`, s >= k);
    dots.forEach((d, i) => d.setAttribute('aria-pressed', String(i === s)));
    opts.onShow?.(s, later);
  };
  const play = () => {
    clear();
    show(0);
    const run = () => { let t = 0; opts.holds.forEach((h, i) => { t += h; later(t, () => show(i + 1)); }); };
    if (opts.intro) opts.intro(later, run); else run();
  };

  dots.forEach((d, i) => d.addEventListener('click', () => { clear(); show(i); }));
  fig.querySelector('.fig-replay')?.addEventListener('click', () => (reduce() ? (clear(), show(last)) : play()));

  if (reduce()) { show(last); return; }
  show(0);
  const seen = new IntersectionObserver(es => {
    if (es.some(e => e.isIntersecting)) { seen.disconnect(); play(); }
  }, { threshold: 0.5 });
  seen.observe(fig);
}
