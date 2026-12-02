import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Element, Root } from 'hast';
import { describe, expect, it, onTestFinished } from 'vitest';
import { linesBefore, rehypeSourceLines } from './source-lines.mjs';

const file = '---\ntitle: T\ndraft: true\n---\n\nFirst paragraph.\n\n## Heading\n';
const body = 'First paragraph.\n\n## Heading\n';
const tempFile = (name: string) => {
  const root = mkdtempSync(join(tmpdir(), 'lines-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  return join(root, name);
};

describe('linesBefore', () => {
  it('counts the front matter and blank lines above the body', () => expect(linesBefore(body, file)).toBe(5));
  it('is zero when the body is the whole file', () => expect(linesBefore(file, file)).toBe(0));
  it('is zero when the body is not in the file', () => expect(linesBefore('other', file)).toBe(0));
});

describe('rehypeSourceLines', () => {
  it('tags blocks with their line in the file', () => {
    const path = tempFile('index.md');
    writeFileSync(path, file);
    const el = (tagName: string, line: number, children: object[] = []) => ({
      type: 'element',
      tagName,
      properties: {},
      position: { start: { line } },
      children,
    });
    const tree = { type: 'root', children: [el('p', 1, [el('em', 1)]), el('h2', 3)] };
    rehypeSourceLines()(tree as unknown as Root, { value: body, path } as Parameters<ReturnType<typeof rehypeSourceLines>>[1]);
    const [p, h2] = tree.children as unknown as Element[];
    expect(p.properties.dataLine).toBe(6);
    expect(h2.properties.dataLine).toBe(8);
    const [em] = p.children as unknown as Element[];
    expect(em.properties.dataLine).toBeUndefined();
  });

  it('wraps MDX components in a tagged div, and marks images, so they can be picked as figures', () => {
    const path = tempFile('index.mdx');
    writeFileSync(path, file);
    const jsx = (name: string, line: number) => ({ type: 'mdxJsxFlowElement', name, attributes: [], position: { start: { line } }, children: [] });
    const img = { type: 'element', tagName: 'img', properties: {}, position: { start: { line: 1 } }, children: [] };
    const raw = { type: 'raw', value: '<img src="/a.png"/>', position: { start: { line: 3 } } };
    const tree = { type: 'root', children: [jsx('ContextStack', 3), jsx('div', 3), img, raw, jsx('img', 1)] };
    rehypeSourceLines()(tree as unknown as Root, { value: body, path } as Parameters<ReturnType<typeof rehypeSourceLines>>[1]);
    const [wrapped, lower, image, html, jsxImg] = tree.children as unknown as Element[];
    expect(wrapped).toMatchObject({ tagName: 'div', properties: { dataLine: 8, dataFigure: 'ContextStack' }, children: [{ name: 'ContextStack' }] });
    expect(lower.type).toBe('mdxJsxFlowElement');
    expect(image.properties).toEqual({ 'data-line': 6, 'data-figure': 'image' });
    expect(html).toMatchObject({ tagName: 'div', properties: { dataLine: 8, dataFigure: 'image' }, children: [raw] });
    expect(jsxImg).toMatchObject({ tagName: 'div', properties: { dataLine: 6, dataFigure: 'image' } });
  });
});
