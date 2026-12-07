// The player for animated walkthrough figures (see docs/figures.md, "Animated walkthroughs"): one
// scene whose objects change as the figure moves through its stages. Pair it with Walkthrough.astro,
// which renders the line of text that says what each stage shows and the stage dots.

export type Later = (ms: number, fn: () => void) => void;

/**
 * Runs a figure's stages. The figure gets `data-stage` and an `at-<k>` class for every stage it has
 * reached, which its CSS reads to move the scene (eg `.my-fig.at-2 .card { opacity: 1 }`).
 *
 * - Plays once when scrolled into view: the optional `intro` first, then each stage after its hold
 *   (`holds[i]` is how long stage i stays before stage i + 1 starts, in ms)
 * - The `.fig-stages` dots jump to a stage and `.fig-replay` starts over
 * - With reduced motion it shows the last stage. Write the markup on the last stage, so the figure
 *   is complete without JS too
 * - `onShow` runs whenever a stage shows (played or jumped to), for anything CSS can't do alone
 *   (eg a counter that climbs). Schedule with its `later`, so a jump or replay cancels it
 */
export function playStages(
  fig: HTMLElement,
  opts: {
    holds: number[];
    intro?: (later: Later, done: () => void) => void;
    onShow?: (stage: number, later: Later) => void;
  },
) {
  const last = opts.holds.length;
  const dots = [...fig.querySelectorAll<HTMLButtonElement>('.fig-stages button')];
  const says = [...fig.querySelectorAll<HTMLElement>('.fig-walk-say [data-s]')];
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timers: number[] = [];
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const later: Later = (ms, fn) => {
    timers.push(window.setTimeout(fn, reduce() ? 0 : ms));
  };
  fig.classList.add('fig-walk');

  const show = (s: number) => {
    fig.dataset.stage = String(s);
    for (let k = 1; k <= last; k++) fig.classList.toggle(`at-${k}`, s >= k);
    dots.forEach((d, i) => d.setAttribute('aria-pressed', String(i === s)));
    says.forEach((el) => el.classList.toggle('on', Number(el.dataset.s) === s));
    opts.onShow?.(s, later);
  };
  const play = () => {
    clear();
    show(0);
    const run = () => {
      let t = 0;
      opts.holds.forEach((h, i) => {
        t += h;
        later(t, () => show(i + 1));
      });
    };
    if (opts.intro) opts.intro(later, run);
    else run();
  };

  // once the reader takes over (a dot or replay), it no longer starts by itself on scroll
  const seen = new IntersectionObserver(
    (es) => {
      if (es.some((e) => e.isIntersecting)) {
        seen.disconnect();
        play();
      }
    },
    { threshold: 0.5 },
  );
  dots.forEach((d, i) =>
    d.addEventListener('click', () => {
      seen.disconnect();
      clear();
      show(i);
    }),
  );
  fig.querySelector('.fig-replay')?.addEventListener('click', () => {
    seen.disconnect();
    if (reduce()) {
      clear();
      show(last);
    } else play();
  });

  if (reduce()) return show(last);
  show(0);
  seen.observe(fig);
}

/**
 * When each item arrives when the same action runs over several groups, one group at a time: items
 * `stagger` seconds apart, with a `pause` between groups (eg files read one folder at a time).
 * Returns each item's delay in seconds, and each group's start and size, so the thing a group comes
 * from can pulse while its items arrive (`--g` and `--n` on `fig-pulse`).
 */
export function groupTimes<T>(
  items: T[],
  groupOf: (item: T) => string,
  { start = 0.4, stagger = 0.5, pause = 1.1 } = {},
) {
  const order = [...new Set(items.map(groupOf))];
  const groups = order.map((key) => ({ key, n: items.filter((x) => groupOf(x) === key).length, start: 0 }));
  groups.reduce((t, g) => {
    g.start = t;
    return t + g.n * stagger + pause;
  }, start);
  const delays = items.map((x, i) => {
    const g = groups.find((g) => g.key === groupOf(x))!;
    return g.start + items.slice(0, i).filter((y) => groupOf(y) === g.key).length * stagger;
  });
  return { delays, group: (key: string) => groups.find((g) => g.key === key) };
}

/** Types `text` into `el` a character at a time, then calls `done`. Use it in a `playStages` intro. */
export function typeText(el: HTMLElement, text: string, later: Later, done: () => void, msPerChar = 55) {
  el.textContent = '';
  [...text].forEach((_, i) => later(msPerChar * (i + 1), () => (el.textContent = text.slice(0, i + 1))));
  later(msPerChar * text.length + 300, done);
}

/**
 * The transform that zooms an SVG group (`.fig-cam`) onto a point: `point` lands on `to` at `scale`.
 * Set it as a CSS variable in the markup and apply it at the stage that focuses there.
 */
export function zoomOn(point: { x: number; y: number }, to: { x: number; y: number }, scale: number): string {
  return `translate(${to.x - scale * point.x}px, ${to.y - scale * point.y}px) scale(${scale})`;
}
