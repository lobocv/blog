// Pre-flight against the deployed site: the page loads, its preview card tags are there, and the
// preview image loads.
import type { LiveCheck, LiveChecker } from '../../app/ports.ts';
import type { LinkCard } from '../../domain/social/standalone.ts';

const TAGS = ['og:title', 'og:description', 'og:image', 'twitter:card', 'twitter:site'];

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };

/** Decodes the HTML entities Astro writes into attributes (eg &amp; in a query string). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e.toLowerCase()] ?? whole;
  });
}

/** The page's meta tags by property (or name). The first of each wins, as crawlers read them. */
export function metaTags(html: string): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const m of tag.slice(5).matchAll(/([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4]);
    }
    const key = attrs.property ?? attrs.name;
    if (key && 'content' in attrs && !(key in tags)) tags[key] = attrs.content;
  }
  return tags;
}

export class HttpLiveChecker implements LiveChecker {
  readonly #timeoutMs: number;

  constructor(timeoutMs = 10_000) {
    this.#timeoutMs = timeoutMs;
  }

  #fetch(url: string) {
    return fetch(url, { headers: { 'user-agent': 'lobocv-share-check' }, redirect: 'follow', signal: AbortSignal.timeout(this.#timeoutMs) });
  }

  #why(err: unknown) {
    const e = err as Error & { cause?: { code?: string } };
    if (e.name === 'TimeoutError') return `timed out after ${this.#timeoutMs / 1000}s`;
    return e.cause?.code ?? e.message;
  }

  async #image(src: string, base: string, label: string): Promise<LiveCheck> {
    try {
      const image = new URL(src, base).toString();
      const img = await this.#fetch(image);
      await img.arrayBuffer();
      const type = img.headers.get('content-type') ?? '';
      return { ok: img.ok && type.startsWith('image/'), message: `${label} loads (${img.status}, ${type || 'no type'})` };
    } catch (err) {
      return { ok: false, message: `${label} loads: ${this.#why(err)}` };
    }
  }

  async check(url: string): Promise<LiveCheck[]> {
    let res: Response;
    let html: string;
    try {
      res = await this.#fetch(url);
      html = await res.text();
    } catch (err) {
      return [{ ok: false, message: `page loads: ${this.#why(err)}` }];
    }
    const out: LiveCheck[] = [];
    const moved = res.redirected && res.url !== url ? `, via ${res.url}` : '';
    out.push({ ok: res.ok, message: `page loads (${res.status}${moved})` });

    const tags = metaTags(html);
    for (const key of TAGS) out.push({ ok: Boolean(tags[key]), message: `${key}: ${tags[key] || 'missing'}` });
    out.push({ ok: tags['twitter:card'] === 'summary_large_image', message: 'large preview card' });

    if (tags['og:image']) {
      out.push(await this.#image(tags['og:image'], res.url || url, 'og:image'));
    }
    return out;
  }

  async imageLoads(url: string): Promise<LiveCheck> {
    try {
      return await this.#image(url, url, new URL(url).pathname);
    } catch (err) {
      return { ok: false, message: `image loads: ${this.#why(err)}` };
    }
  }

  async card(url: string): Promise<LinkCard> {
    try {
      const res = await this.#fetch(url);
      const tags = metaTags(await res.text());
      if (!res.ok) return {};
      const image = tags['og:image'] && new URL(tags['og:image'], res.url || url).toString();
      return {
        ...(tags['og:title'] && { title: tags['og:title'] }),
        ...(tags['og:description'] && { summary: tags['og:description'] }),
        ...(image && { image }),
      };
    } catch {
      // An unreachable page (or an og:image that isn't a URL) gives no card; pre-flight says why.
      return {};
    }
  }

  async redirects(url: string, to: string): Promise<LiveCheck> {
    const path = new URL(url).pathname;
    try {
      const res = await this.#fetch(url);
      const html = await res.text();
      if (!res.ok) return { ok: false, message: `${path} isn't live yet (${res.status}). It works once the site is deployed` };
      const refresh = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag).find((tag) => /http-equiv\s*=\s*["']?refresh/i.test(tag));
      const target = refresh && /content\s*=\s*["'][^"']*?url=([^"']+)["']/i.exec(refresh)?.[1];
      if (!target) return { ok: false, message: `${path} loads but doesn't redirect` };
      const goes = new URL(decodeEntities(target.trim()), res.url || url);
      const got = `${goes.pathname}${goes.search}`;
      return got === to ? { ok: true, message: `${path} goes to ${to}` } : { ok: false, message: `${path} goes to ${got}, not ${to}` };
    } catch (err) {
      return { ok: false, message: `${path}: ${this.#why(err)}` };
    }
  }
}
