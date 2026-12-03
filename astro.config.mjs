import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';
import fs from 'node:fs';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { unified, rehypeHeadingIds } from '@astrojs/markdown-remark';
import { rehypeCaptions, rehypeHeadingAnchors } from './src/lib/markdown/rehype.mjs';
import { shikiConfig } from './src/lib/markdown/shiki.mjs';
import { legacyRedirects } from './src/lib/redirects.mjs';
import { rehypeNotes } from './src/lib/markdown/notes.mjs';
import { rehypeSourceLines } from './src/lib/markdown/source-lines.mjs';
import { SITE } from './shared/site.ts';

// `astro dev` shows drafting notes (@@ ...) on the page; a build drops or rejects them
const dev = process.argv.includes('dev');
// The writing editor's preview (see docs/editor/architecture.md): pages carry source lines and a
// script that talks to the editor. Astro's content cache notices the different config and
// re-renders, so pages cached by a plain `just dev` don't show up untagged.
const editorPreview = dev && process.env.EDITOR_PREVIEW === '1';
const editorBridge = {
  name: 'editor-bridge',
  hooks: {
    'astro:config:setup': ({ injectScript, injectRoute }) => {
      injectScript('page', "import { startBridge } from '/shared/preview.ts'; startBridge(window);");
      // One figure on its own, for the editor's Source view (src/lib/editor-figure.astro).
      injectRoute({ pattern: '/_editor/figure', entrypoint: './src/lib/editor-figure.astro', prerender: false });
    },
  },
};

// /projects/ stays out of the sitemap until a project is published, and short links (/s/) always do
const publishedProjects = fs.existsSync('src/content/projects')
  ? fs.readdirSync('src/content/projects').filter(d => {
      const f = `src/content/projects/${d}/index.mdx`;
      return fs.existsSync(f) && !/^draft:\s*true\s*$/m.test(fs.readFileSync(f, 'utf8').split('---')[1] ?? '');
    })
  : [];

export default defineConfig({
  site: SITE,
  build: { format: 'directory' },
  integrations: [...(editorPreview ? [editorBridge] : []), mdx(), sitemap({ filter: page => (publishedProjects.length > 0 || !page.includes('/projects/')) && !page.includes('/s/') })],
  devToolbar: { enabled: !editorPreview },
  // /about/ was folded into the journey page
  redirects: { ...legacyRedirects('src/content/articles'), '/about': '/journey/' },
  markdown: {
    processor: unified({ remarkPlugins: [remarkMath], rehypePlugins: [...(editorPreview ? [rehypeSourceLines] : []), [rehypeNotes, { dev }], rehypeKatex, rehypeHeadingIds, rehypeHeadingAnchors, rehypeCaptions] }),
    shikiConfig,
  },
});
