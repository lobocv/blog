import { cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { markdown } from './markdown.tsx';

afterEach(cleanup);
const html = (text: string) => render(<div>{markdown(text)}</div>).container.innerHTML;

describe('markdown', () => {
  it("formats a reply's bold, lists, code and links", () => {
    const text = '**Root:** text\n\n- one\n- two\n\nSee `orders.md` and [site](https://example.com)\n\n```\nlet a = 1;\n```';
    expect(html(text)).toBe(
      '<div><p><strong>Root:</strong> text</p><ul><li><p>one</p></li><li><p>two</p></li></ul>' +
        '<p>See <code>orders.md</code> and <a href="https://example.com" target="_blank" rel="noreferrer">site</a></p>' +
        '<pre><code>let a = 1;</code></pre></div>',
    );
  });

  it('shows HTML and non-web links as plain text', () => {
    const out = html('<img src=x onerror=alert(1)> and [x](javascript:alert(1))');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<a ');
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('keeps single line breaks in a paragraph', () => {
    expect(html('First line\nSecond line')).toBe('<div><p>First line\nSecond line</p></div>');
  });
});
